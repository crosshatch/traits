import { SqliteClient } from "@effect/sql-sqlite-node"
import { generateDrizzleJson, generateMigration, pushSchema } from "drizzle-kit/payload/sqlite"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import { Array, Context, Effect, FileSystem, Layer, Path, Result, Schema as S } from "effect"
import { Reactivity } from "effect/reactivity"
import { SqlSchema } from "effect/sql"

import { GitRoot } from "../Git/GitRoot.ts"
import { relations, T } from "../Tables/index.ts"
import { copyAssessments } from "./copyAssessments.ts"
import { DatabaseError, DatabaseErrorReason, DatabaseSchemaPlan } from "./DatabaseError.ts"
import * as Prune from "./Prune/usage.ts"

export class Database extends Context.Service<
  Database,
  SqliteDrizzle.EffectSQLiteNodeDatabase<typeof relations> & {
    /** The SQLite client behind the Drizzle API, for transactions and raw statements. */
    readonly $client: SqliteClient.SqliteClient
  }
>()("traits/Database/Database") {}

export const filename = "traits.sqlite"

export const attempt = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.catchIf(operation, S.is(DatabaseErrorReason.cases.Query.fields.cause), (cause) =>
    DatabaseError.make({ reason: DatabaseErrorReason.cases.Query.make({ cause }) })
  )

/** SQLite takes the write lock immediately. Keep model requests outside the transaction. */
export const transaction = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Database.use((db) => operation.pipe(db.$client.withTransaction, attempt))

const definitions = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ sql: S.String }),
  execute: () =>
    Effect.flatMap(
      SqliteClient.SqliteClient,
      (client) =>
        client`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY tbl_name, type DESC, name`
    )
})

const expectedSchema = Effect.all(
  [Effect.promise(() => generateDrizzleJson({})), Effect.promise(() => generateDrizzleJson(T))],
  { concurrency: "unbounded" }
).pipe(Effect.flatMap(([empty, current]) => Effect.promise(() => generateMigration(empty, current))))

const open = Effect.fnUntraced(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(directory, filename)
  const stat = yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
  if (stat !== undefined && stat.type !== "File")
    return yield* DatabaseError.make({ reason: DatabaseErrorReason.cases.NotRegularFile.make({ path: file }) })
  const client = yield* SqliteClient.make({ filename: file, disableWAL: true, busyTimeout: "5 seconds" }).pipe(
    Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make)
  )
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations }).pipe(
    Effect.provideService(SqliteClient.SqliteClient, client)
  )
  // Check under the write lock so concurrent CLI and MCP launches initialize an empty store only once.
  yield* Effect.gen(function* () {
    const actual = yield* definitions().pipe(
      Effect.map(Array.map(({ sql }) => sql)),
      Effect.catchTags({
        SchemaError: (cause) => DatabaseError.make({ reason: DatabaseErrorReason.cases.InvalidData.make({ cause }) })
      }),
      Effect.provideService(SqliteClient.SqliteClient, client)
    )
    const services = yield* Effect.context()
    const runPromise = Effect.runPromiseWith(services)
    const push = (signal: AbortSignal) =>
      pushSchema(T, {
        query: <Row>(query: string, params?: Array<unknown>) =>
          client.unsafe(query, params).pipe(
            Effect.map((rows) => Array.fromIterable(rows) as Array<Row>),
            (effect) => runPromise(effect, { signal })
          ),
        run: (query) => client.unsafe(query).pipe(Effect.asVoid, (effect) => runPromise(effect, { signal })),
        batch: (statements) =>
          Effect.forEach(statements, (query) => client.unsafe(query), { discard: true, concurrency: 1 }).pipe(
            (effect) => runPromise(effect, { signal })
          )
      })
    if (Array.isReadonlyArrayEmpty(actual)) {
      yield* Effect.tryPromise({
        try: (signal) => push(signal).then((schema) => schema.apply()),
        catch: (cause) => DatabaseError.make({ reason: DatabaseErrorReason.cases.SchemaInitialization.make({ cause }) })
      })
    } else {
      const drift = Effect.fnUntraced(function* (plan: DatabaseSchemaPlan) {
        const expected = yield* expectedSchema
        return yield* DatabaseError.make({
          reason: DatabaseErrorReason.cases.SchemaDrift.make({ path: file, actual, expected, plan })
        })
      })
      const derived = yield* Effect.tryPromise({
        try: (signal) => push(signal).then((schema) => schema.sqlStatements),
        catch: (cause) => cause
      }).pipe(Effect.result)
      if (Result.isFailure(derived)) {
        if (S.is(DatabaseErrorReason.cases.Query.fields.cause)(derived.failure))
          return yield* Effect.fail(derived.failure)
        return yield* drift(DatabaseSchemaPlan.cases.Underivable.make({ cause: derived.failure }))
      }
      if (Array.isArrayNonEmpty(derived.success))
        return yield* drift(DatabaseSchemaPlan.cases.Statements.make({ statements: derived.success }))
    }
    yield* Prune.usage.pipe(Effect.provideService(Database, db))
  }).pipe(client.withTransaction)
  return { db, created: stat === undefined }
})

const catchInitializationErrors = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.catchIf(operation, S.is(DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
    DatabaseError.make({ reason: DatabaseErrorReason.cases.FileSystem.make({ cause }) })
  ).pipe(attempt)

export const openAt = (directory: string) =>
  open(directory).pipe(
    Effect.map(({ db }) => db),
    catchInitializationErrors
  )

export const layer = Effect.gen(function* () {
  const { root, main } = yield* GitRoot
  const { db, created } = yield* open(root)
  if (created && main !== undefined && main !== root) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const shared = yield* fs.realPath(main).pipe(Effect.orElseSucceed(() => root))
    if (shared !== root) {
      yield* copyAssessments(path.join(shared, filename)).pipe(
        Effect.provideService(SqliteClient.SqliteClient, db.$client)
      )
    }
  }
  return db
}).pipe(catchInitializationErrors, Layer.effect(Database))
