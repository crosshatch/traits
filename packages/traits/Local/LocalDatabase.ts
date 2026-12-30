import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as Semaphore from "effect/Semaphore"
import * as SqlSchema from "effect/sql/SqlSchema"

import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/index.ts"
import { relations, T } from "../Tables/index.ts"

const client = Effect.fn("LocalDatabase.client")(
  function* (directory: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const file = path.join(directory, Database.filename)
    const existing = yield* fs.lstat(file).pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
    if (existing !== undefined && existing.type !== "File") {
      return yield* Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.NotRegularFile.make({ path: file })
      })
    }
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
export const layerClientFromDirectory = (directory: string) =>
  Layer.effect(SqliteClient.SqliteClient, client(directory))

const definitions = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ sql: S.String }),
  execute: () =>
    SqliteClient.SqliteClient.use(
      (client) =>
        client`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY tbl_name, type DESC, name`
    )
})

// oxlint-disable-next-line custom/no-single-use-module-bindings -- One semaphore must serialize every opening.
const opening = Semaphore.makeUnsafe(1)

/** The Drizzle database over the supplied client, with the current schema. */
const database = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations })
  const { generateDrizzleJson, generateMigration, pushSchema } = yield* Effect.promise(
    () => import("drizzle-kit/payload/sqlite")
  )
  // Check under the write lock so concurrent CLI and MCP launches initialize an empty store only once.
  yield* Effect.gen(function* () {
    const actual = yield* definitions().pipe(
      Effect.map(Array.map((row) => row.sql)),
      Effect.catchTags({
        SchemaError: Database.invalidData
      })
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
    const drift = Effect.fnUntraced(function* (plan: Database.DatabaseSchemaPlan) {
      const empty = yield* Effect.promise(() => generateDrizzleJson({}))
      const current = yield* Effect.promise(() => generateDrizzleJson(T))
      const expected = yield* Effect.promise(() => generateMigration(empty, current))
      return yield* Database.DatabaseError.make({
        reason: Database.DatabaseErrorReason.cases.SchemaDrift.make({
          path: client.config.filename,
          actual,
          expected,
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
    if (Array.isReadonlyArrayEmpty(actual)) {
      for (const statement of statements) {
        yield* client.unsafe(statement).pipe(
          Effect.mapError((cause) =>
            Database.DatabaseError.make({
              reason: Database.DatabaseErrorReason.cases.SchemaInitialization.make({ cause })
            })
          )
        )
      }
    } else if (Array.isArrayNonEmpty(statements)) {
      return yield* drift(Database.DatabaseSchemaPlan.cases.Statements.make({ statements }))
    }
  }).pipe(client.withTransaction, opening.withPermits(1))
  return db
}).pipe(Database.attempt, Layer.effect(Database.Database))

/** The database in a directory, with its own connection even beside another database in the same layer graph. */
export const layerFromDirectory = (directory: string) =>
  Layer.fresh(database).pipe(Layer.provide(layerClientFromDirectory(directory)))

/** The repository's database, in its main checkout, which every worktree shares. */
export const layerFromGitRoot = GitRoot.use((git) => Effect.succeed(layerFromDirectory(git.main ?? git.root))).pipe(
  Layer.unwrap
)
