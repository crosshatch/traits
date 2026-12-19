import { Schema as S } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitName } from "../Trait/index.ts"
import { Violation } from "./Violation.ts"

/** A trait whose check of the file could not finish, and why. */
export type IncompleteCheck = typeof IncompleteCheck.Type
export const IncompleteCheck = S.Struct({
  trait: TraitName,
  reason: IncompleteAssessmentReason
})

/** Everything to act on or know about one file. */
export type FileFindings = typeof FileFindings.Type
export const FileFindings = S.Struct({
  /** The file's path, relative to the workspace root. */
  path: WorkspacePath,
  violations: S.NonEmptyArray(Violation).pipe(S.optionalKey),
  incomplete: S.NonEmptyArray(IncompleteCheck).pipe(S.optionalKey)
})
  .annotate({ description: "Everything to act on or know about one file." })
  .check(
    S.makeFilter(({ violations, incomplete }) => violations !== undefined || incomplete !== undefined, {
      message: "A file needs at least one violation or incomplete check to be reported."
    })
  )
