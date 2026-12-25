import { SqliteClient } from "@effect/sql-sqlite-node"
import { lte } from "drizzle-orm"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import { Array, Clock, Effect, FileSystem, Layer, Path, Schema as S, String } from "effect"
import { Reactivity } from "effect/reactivity"
import { SqlSchema } from "effect/sql"

import { AllowanceWindow } from "../Allowance/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { relations, T } from "../Tables/index.ts"
import { schema } from "./schema.ts"

const stat = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
})

const client = Effect.fn("LocalDatabase.client")(
  function* (directory: string) {
    const path = yield* Path.Path
    const file = path.join(directory, Database.filename)
    const existing = yield* stat(file)
    if (existing !== undefined && existing.type !== "File")
      return yield* Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.NotRegularFile.make({ path: file })
      })
    return yield* SqliteClient.make({ filename: file, disableWAL: true, busyTimeout: "5 seconds" }).pipe(
      Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make)
    )
  },
  Effect.catchIf(S.is(Database.DatabaseErrorReason.cases.FileSystem.fields.cause), (cause) =>
    Database.DatabaseError.make({ reason: Database.DatabaseErrorReason.cases.FileSystem.make({ cause }) })
  ),
  Database.attempt
)

/** The SQLite client of the database in a directory. */
export const clientAt = (directory: string) => Layer.effect(SqliteClient.SqliteClient, client(directory))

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

// SQLite strips trailing semicolons when storing CREATE statements.
const expected = new Set(Array.map(schema, (statement) => String.replace(statement, /;\s*$/u, "")))
const current = (actual: ReadonlyArray<string>) =>
  actual.length === expected.size && Array.every(actual, (statement) => expected.has(statement))

/** The Drizzle database over the supplied client, with the current schema. */
const database = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations })
  // Check under the write lock so concurrent CLI and MCP launches initialize an empty store only once.
  yield* Effect.gen(function* () {
    const actual = yield* definitions().pipe(
      Effect.map(Array.map(({ sql }) => sql)),
      Effect.catchTags({
        SchemaError: Database.invalidData
      })
    )
    if (Array.isReadonlyArrayEmpty(actual)) {
      for (const statement of schema)
        yield* client.unsafe(statement).pipe(
          Effect.mapError((cause) =>
            Database.DatabaseError.make({
              reason: Database.DatabaseErrorReason.cases.SchemaInitialization.make({ cause })
            })
          )
        )
    } else if (!current(actual)) {
      // Older stores may use equivalent SQL. Only ask Drizzle for a migration plan on a mismatch.
      const { pushSchema } = yield* Effect.promise(() => import("drizzle-kit/payload/sqlite"))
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
      const drift = Effect.fnUntraced(function* (plan: Database.DatabaseSchemaPlan) {
        return yield* Database.DatabaseError.make({
          reason: Database.DatabaseErrorReason.cases.SchemaDrift.make({
            path: client.config.filename,
            actual,
            expected: schema,
            plan
          })
        })
      })
      const statements = yield* Effect.tryPromise({
        try: (signal) => push(signal).then((schema) => schema.sqlStatements),
        catch: (cause) =>
          S.is(Database.DatabaseErrorReason.cases.Query.fields.cause)(cause)
            ? cause
            : Database.DatabaseSchemaPlan.cases.Underivable.make({ cause })
      }).pipe(Effect.catchTags({ Underivable: drift }))
      if (Array.isArrayNonEmpty(statements))
        return yield* drift(Database.DatabaseSchemaPlan.cases.Statements.make({ statements }))
    }
    const now = yield* Clock.currentTimeMillis
    yield* db.delete(T.usage).where(lte(T.usage.created, now - AllowanceWindow))
  }).pipe(client.withTransaction)
  return db
}).pipe(Database.attempt, Layer.effect(Database.Database))

/** The database in a directory, with its own connection even beside another database in the same layer graph. */
export const layerAt = (directory: string) => Layer.fresh(database).pipe(Layer.provide(clientAt(directory)))

/** The repository's database, in its main checkout, which every worktree shares. */
export const layerFromGitRoot = GitRoot.use(({ root, main }) => Effect.succeed(layerAt(main ?? root))).pipe(
  Layer.unwrap
)
