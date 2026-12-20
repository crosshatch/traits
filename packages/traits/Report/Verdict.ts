import { Schema as S } from "effect"

import { DismissalReason } from "../Assessment/DismissalReason.ts"
import { ViolationMetadata } from "./Violation.ts"

export type Verdict = typeof Verdict.Type
export const Verdict = S.TaggedUnion({
  Compliant: {},
  NotApplicable: {},
  Inconclusive: { reason: S.Literals(["applicability", "adherence"]) },
  Violation: ViolationMetadata.fields,
  Dismissed: { reason: DismissalReason }
})
