import type { SQLWrapper } from "drizzle-orm"
import { SQLiteDialect } from "drizzle-orm/sqlite-core"
import { Array, Context, Effect, Layer, Option, Schema as S, pipe } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

import { Batch, type Statement, Results, route } from "./Batch.ts"
import { attempt, Database } from "./Database.ts"
import { DatabaseError } from "./DatabaseError.ts"

export class Sqlite extends Context.Service<
  Sqlite,
  {
    /** Execute the prepared statements atomically, returning one row set per statement in order. */
    readonly batch: (statements: ReadonlyArray<Statement>) => Effect.Effect<Results, DatabaseError>
  }
>()("traits/Database/Sqlite") {}

/** Execute a batch sequentially in a single SQLite transaction on either backend. */
export const resolve = Effect.gen(function* () {
  const db = yield* Database
  const { $client } = db
  const supplied = yield* Effect.serviceOption(Sqlite)
  const driver = Option.isSome(supplied)
    ? supplied.value
    : Sqlite.of({
        batch: (batch) =>
          Effect.forEach(batch, ({ sql, params }) => $client.unsafe<Results[number][number]>(sql, params), {
            concurrency: 1
          }).pipe($client.withTransaction, attempt)
      })
  const dialect = new SQLiteDialect()
  return {
    db,
    batch: (queries: ReadonlyArray<SQLWrapper>) =>
      pipe(
        Array.map(queries, (query) => {
          const { sql, params } = dialect.sqlToQuery(query.getSQL())
          return { sql, params }
        }),
        S.decodeUnknownEffect(Batch),
        Effect.mapError(error),
        Effect.flatMap(driver.batch)
      )
  }
})

export const remote = (origin: string) =>
  Layer.effect(
    Sqlite,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient
      return Sqlite.of({
        batch: (batch) => {
          if (batch.length === 0) return Effect.succeed([])
          const read = Array.every(batch, ({ sql }) => /^select\s/iu.test(sql))
          const send = HttpClientRequest.post(origin + route).pipe(
            HttpClientRequest.bodyJsonUnsafe(batch),
            client.execute
          )
          return send.pipe(
            Effect.filterOrElse(
              (response) => !read || response.status < 500,
              () => send
            ),
            Effect.flatMap(HttpClientResponse.filterStatusOk),
            Effect.flatMap(HttpClientResponse.schemaBodyJson(Results)),
            Effect.filterOrFail(
              (rows) => rows.length === batch.length,
              () => "Incomplete SQLite batch" as const
            ),
            Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
            Effect.timeout("30 seconds"),
            Effect.mapError(error)
          )
        }
      })
    })
  )

export const error = (cause: unknown) => DatabaseError.make({ reason: { _tag: "AssessmentStore", cause } })
