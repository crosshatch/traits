import { SqliteClient } from "@effect/sql-sqlite-node"
import { pushSchema } from "drizzle-kit/payload/sqlite"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import { Array, Context, Effect, FileSystem, Layer, Path, Record, Schema as S } from "effect"
import { Reactivity } from "effect/reactivity"
import { SqlSchema } from "effect/sql"

import { GitRoot } from "../Git/GitRoot.ts"
import { relations, T } from "../Tables/index.ts"
import { copyAssessments } from "./copyAssessments.ts"
import { DatabaseError, DatabaseErrorReason } from "./DatabaseError.ts"
import * as Prune from "./Prune.ts"

export class Database extends Context.Service<
  Database,
  SqliteDrizzle.EffectSQLiteNodeDatabase<typeof relations> & {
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

const columnsOf = SqlSchema.findAll({
  Request: S.String,
  Result: S.Struct({ name: S.String }),
  execute: (table) =>
    Effect.flatMap(SqliteClient.SqliteClient, (client) => client`SELECT name FROM pragma_table_info(${table})`)
})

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
    const tables = yield* client.unsafe("SELECT 1 FROM sqlite_schema WHERE type = 'table' LIMIT 1")
    if (tables.length === 0) {
      const services = yield* Effect.context()
      const runPromise = Effect.runPromiseWith(services)
      yield* Effect.tryPromise({
        try: (signal) =>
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
          }).then((schema) => schema.apply()),
        catch: (cause) => DatabaseError.make({ reason: DatabaseErrorReason.cases.SchemaInitialization.make({ cause }) })
      })
    } else {
      const columns: Array<string> = []
      for (const table of Record.values(T)) {
        const config = getTableConfig(table)
        const rows = yield* columnsOf(config.name).pipe(
          Effect.catchTags({
            SchemaError: (cause) =>
              DatabaseError.make({ reason: DatabaseErrorReason.cases.InvalidData.make({ cause }) })
          }),
          Effect.provideService(SqliteClient.SqliteClient, client)
        )
        const existing = new Set(Array.map(rows, (row) => row.name))
        for (const { name } of config.columns) {
          if (!existing.has(name)) columns.push(`${config.name}.${name}`)
        }
      }
      if (Array.isArrayNonEmpty(columns))
        return yield* DatabaseError.make({
          reason: DatabaseErrorReason.cases.MissingColumns.make({ path: file, columns })
        })
    }
    yield* Prune.run(db)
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
