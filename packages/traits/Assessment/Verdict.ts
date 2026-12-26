import { Schema as S } from "effect"

import { Reason } from "../schema/index.ts"

export const UncertaintyReason = S.Literals(["applicability", "conformance"])

/** What one segment's probabilities amount to under a threshold. */
export type Verdict = typeof Verdict.Type
export const Verdict = S.TaggedUnion({
  Conforming: {},
  NotApplicable: {},
  Uncertain: { reason: UncertaintyReason },
  Deviation: {},
  Dismissed: { reason: Reason }
})
