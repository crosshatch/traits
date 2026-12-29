import { Schema as S } from "effect"

import * as Check from "../Check/index.ts"
import { WorkspacePath } from "../schema/index.ts"
import { Tension } from "../Tension/Tension.ts"
import * as Finding from "./Finding.ts"
import { IncompleteCheck } from "./IncompleteCheck.ts"

/** A check's findings and incomplete checks, with any contradictions between traits and unanswered comparisons. */
export type ReportResults = typeof ReportResults.Type
export const ReportResults = S.Struct({
  incompleteComparisons: Check.IncompleteComparisons.pipe(S.optionalKey),
  contradictions: S.NonEmptyArray(Tension).pipe(S.optionalKey),
  findings: S.Array(Finding.Finding),
  incomplete: S.Array(S.Struct({ path: WorkspacePath, check: IncompleteCheck }))
})
