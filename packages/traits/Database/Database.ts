import type * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import type * as SqliteDrizzle from "drizzle-orm/effect-sqlite-node"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import type { relations } from "../Tables/index.ts"
import { DatabaseError, DatabaseErrorReason } from "./DatabaseError.ts"

export class Database extends Context.Service<
  Database,
  SqliteDrizzle.EffectSQLiteNodeDatabase<typeof relations> & {
    /** The SQLite client behind the Drizzle API, for transactions and raw statements. */
    readonly $client: SqliteClient.SqliteClient
  }
>()("traits/Database/Database") {}

export const filename = "traits.sqlite"

/** Whether a path names the database or a file SQLite keeps beside it, such as its journal, in any directory. */
export const isFile = (path: string) => /(?:^|\/)traits\.sqlite(?:-[^/]*)?$/u.test(path)

export const attempt = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.catchIf(operation, S.is(DatabaseErrorReason.cases.Query.fields.cause), (cause) =>
    DatabaseError.make({ reason: DatabaseErrorReason.cases.Query.make({ cause }) })
  )

/** SQLite takes the write lock immediately. Keep model requests outside the transaction. */
export const transaction = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Database.use((db) => operation.pipe(db.$client.withTransaction, attempt))
