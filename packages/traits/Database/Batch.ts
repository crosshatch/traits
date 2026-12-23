import { Schema as S } from "effect"

export const version = 4
export const route = `/v${version}/batch`
const Value = S.Union([S.String, S.Finite, S.Null])
export type Statement = typeof Statement.Type
export const Statement = S.Struct({
  sql: S.NonEmptyString,
  params: S.Array(Value)
})
export const Batch = S.Array(Statement)
export type Results = typeof Results.Type
export const Results = S.Record(S.String, Value).pipe(S.Array, S.Array)
