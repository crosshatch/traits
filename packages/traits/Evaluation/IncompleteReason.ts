import { Schema as S } from "effect"

/** Operational causes identified locally, without requesting an explanation from the model. */
export type IncompleteReason = typeof IncompleteReason.Type
export const IncompleteReason = S.TaggedUnion({
  BudgetExhausted: {},
  ModelUnavailable: {},
  ModelRateLimited: {},
  RequestRejected: {},
  ModelTimeout: {},
  InvalidModelResponse: {},
  PreludeFailed: {}
})
