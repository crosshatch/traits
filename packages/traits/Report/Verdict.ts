import { Schema as S } from "effect"

import { Reason } from "../schema/index.ts"
import { DeviationMetadata } from "./Deviation.ts"

export type Verdict = typeof Verdict.Type
export const Verdict = S.TaggedUnion({
  Compliant: {},
  NotApplicable: {},
  Uncertain: { reason: S.Literals(["applicability", "adherence"]) },
  Deviation: DeviationMetadata.fields,
  Dismissed: { reason: Reason }
})
