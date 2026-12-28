import { Schema as S } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/index.ts"
import { WorkspacePath } from "../schema/index.ts"

/** A trait whose check of the file could not finish, and why. */
export type IncompleteCheck = typeof IncompleteCheck.Type
export const IncompleteCheck = S.Struct({
  trait: WorkspacePath,
  reason: IncompleteAssessmentReason.IncompleteAssessmentReason
})
