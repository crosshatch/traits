import { Schema as S } from "effect"

import { Reason } from "../schema/Reason.ts"
import { ViolationMetadata } from "./Violation.ts"

export type Verdict = typeof Verdict.Type
export const Verdict = S.TaggedUnion({
  Compliant: {},
  NotApplicable: {},
  Inconclusive: { reason: S.Literals(["applicability", "adherence"]) },
  Violation: ViolationMetadata.fields,
  Dismissed: { reason: Reason }
})
