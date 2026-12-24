import { SqliteClient } from "@effect/sql-sqlite-node"
import { generateDrizzleJson, generateMigration, pushSchema } from "drizzle-kit/payload/sqlite"
import { lte } from "drizzle-orm"
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import { Array, Clock, Context, Effect, Layer, Schema as S } from "effect"
import { SqlSchema } from "effect/sql"

import { AllowanceWindow } from "../Allowance/AllowanceWindow.ts"
import { relations, T } from "../Tables/index.ts"
import { DatabaseError, DatabaseErrorReason, DatabaseSchemaPlan } from "./DatabaseError.ts"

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

/** The Drizzle database over the supplied client, with the current schema. */
export const layer = Effect.gen(function* () {
  const client = yield* SqliteClient.SqliteClient
  const db = yield* SqliteDrizzle.makeWithDefaults({ relations })
  // Check under the write lock so concurrent CLI and MCP launches initialize an empty store only once.
  yield* Effect.gen(function* () {
    const actual = yield* definitions().pipe(
      Effect.map(Array.map(({ sql }) => sql)),
      Effect.catchTags({
        SchemaError: (cause) => DatabaseError.make({ reason: DatabaseErrorReason.cases.InvalidData.make({ cause }) })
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
    if (Array.isReadonlyArrayEmpty(actual)) {
      yield* Effect.tryPromise({
        try: (signal) => push(signal).then((schema) => schema.apply()),
        catch: (cause) => DatabaseError.make({ reason: DatabaseErrorReason.cases.SchemaInitialization.make({ cause }) })
      })
    } else {
      const drift = Effect.fnUntraced(function* (plan: DatabaseSchemaPlan) {
        const expected = yield* expectedSchema
        return yield* DatabaseError.make({
          reason: DatabaseErrorReason.cases.SchemaDrift.make({ path: client.config.filename, actual, expected, plan })
        })
      })
      const statements = yield* Effect.tryPromise({
        try: (signal) => push(signal).then((schema) => schema.sqlStatements),
        catch: (cause) =>
          S.is(DatabaseErrorReason.cases.Query.fields.cause)(cause)
            ? cause
            : DatabaseSchemaPlan.cases.Underivable.make({ cause })
      }).pipe(Effect.catchTags({ Underivable: drift }))
      if (Array.isArrayNonEmpty(statements))
        return yield* drift(DatabaseSchemaPlan.cases.Statements.make({ statements }))
    }
    const now = yield* Clock.currentTimeMillis
    yield* db.delete(T.usage).where(lte(T.usage.created, now - AllowanceWindow))
  }).pipe(client.withTransaction)
  return db
}).pipe(attempt, Layer.effect(Database))
