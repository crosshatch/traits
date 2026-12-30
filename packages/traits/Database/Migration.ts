import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Reactivity from "effect/reactivity/Reactivity"
import * as S from "effect/Schema"
import * as SqlSchema from "effect/sql/SqlSchema"

import * as DatabaseError from "./DatabaseError.ts"

/** SQL in release order, with the exact definitions SQLite stores after this step. */
export type Migration = typeof Migration.Type
export const Migration = S.Struct({ name: S.String, statements: S.Array(S.String), definitions: S.Array(S.String) })

/** Include views, triggers and the full text of constraints. SQLite reserves names starting with sqlite_. */
export const definitions = SqlSchema.findAll({
  Request: S.Void,
  Result: S.Struct({ sql: S.String }),
  execute: () =>
    SqliteClient.SqliteClient.use(
      (client) =>
        client`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND lower(name) NOT GLOB 'sqlite_*' ORDER BY tbl_name, type DESC, name`
    )
})().pipe(Effect.map(Array.map((row) => row.sql)), Effect.catchTags({ SchemaError: DatabaseError.invalidData }))

type Step = Omit<Migration, "definitions">

export const applyMigration = Effect.fn("Database.applyMigration")(function* (migration: Step) {
  const client = yield* SqliteClient.SqliteClient
  // Renames must rewrite references even while foreign key enforcement is off for table rebuilds.
  yield* client.unsafe("PRAGMA legacy_alter_table = OFF")
  yield* Effect.forEach(migration.statements, (statement) => client.unsafe(statement), {
    concurrency: 1,
    discard: true
  }).pipe(
    Effect.mapError((cause) =>
      DatabaseError.DatabaseError.make({
        reason: DatabaseError.DatabaseErrorReason.cases.Migration.make({ name: migration.name, cause })
      })
    )
  )
})

/** Replay only during code generation and tests. Opening a store just reads the recorded definitions. */
export const compileMigrations = Effect.fn("Database.compileMigrations")(
  function* (steps: ReadonlyArray<Step>) {
    const client = yield* SqliteClient.make({ filename: ":memory:", disableWAL: true })
    yield* client.unsafe("PRAGMA foreign_keys = OFF")
    return yield* Effect.forEach(
      steps,
      Effect.fnUntraced(function* (step) {
        yield* applyMigration(step)
        return Migration.make({ ...step, definitions: yield* definitions })
      }),
      { concurrency: 1 }
    ).pipe(Effect.provideService(SqliteClient.SqliteClient, client), client.withTransaction)
  },
  Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
  Effect.scoped
)
