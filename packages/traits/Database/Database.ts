import * as Effect from "effect/Effect"
import * as S from "effect/Schema"
import * as SqlClient from "effect/sql/SqlClient"
import type { Cardinality, Dialect, ParamsArg, Query } from "reylo"
import { effect } from "reylo/effect"

import { DatabaseError, DatabaseErrorReason } from "./DatabaseError.ts"

export const filename = "traits.sqlite"

/** Whether a path names the database or a file SQLite keeps beside it, such as its journal, in any directory. */
export const isFile = (path: string) => /(?:^|\/)traits\.sqlite(?:-[^/]*)?$/u.test(path)

export const attempt = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.catchIf(operation, S.is(DatabaseErrorReason.cases.Query.fields.cause), (cause) =>
    DatabaseError.make({ reason: DatabaseErrorReason.cases.Query.make({ cause }) })
  )

/** Runs an imported query on the database, inside the open transaction when there is one. */
export const run = <Params, Row, C extends Cardinality, D extends Dialect>(
  query: Query<Params, Row, C, D>,
  ...params: ParamsArg<Params>
) => effect(query, ...params).pipe(attempt)

/** SQLite takes the write lock immediately. Keep model requests outside the transaction. */
export const transaction = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  SqlClient.SqlClient.use((db) => operation.pipe(db.withTransaction, attempt))
