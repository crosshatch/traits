import { Schema as S } from "effect"

import { Checks } from "../schema/index.ts"
import { RetrievalRequest } from "./RetrievalRequest.ts"

/** Only the provider can certify what the rendered evidence establishes. */
export type RetrievalOutcome = typeof RetrievalOutcome.Type
export const RetrievalOutcome = S.TaggedUnion({
  Complete: { question: S.String.check(Checks.isNonBlankPattern), evidence: S.String.check(Checks.isNonBlankPattern) },
  Truncated: {},
  Unresolved: {},
  Unsupported: {}
})

export type RetrievalObservation = typeof RetrievalObservation.Type
export const RetrievalObservation = S.Struct({
  request: RetrievalRequest,
  outcome: RetrievalOutcome
})
