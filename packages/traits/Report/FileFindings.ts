import { Array, Record, Schema as S } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/index.ts"
import { atLeastOne, WorkspacePath } from "../schema/index.ts"
import { TraitGuidance } from "../Trait/index.ts"
import { violations } from "./Finding.ts"
import type { Report } from "./Report.ts"
import { Violation } from "./Violation.ts"

/** A trait whose check of the file could not finish, and why. */
export type IncompleteCheck = typeof IncompleteCheck.Type
export const IncompleteCheck = S.Struct({
  trait: WorkspacePath,
  reason: IncompleteAssessmentReason.IncompleteAssessmentReason
})

/** Everything to act on or know about one file. */
export type FileFindings = typeof FileFindings.Type
export const FileFindings = atLeastOne(
  { violations: S.NonEmptyArray(Violation), incomplete: S.NonEmptyArray(IncompleteCheck) },
  {
    /** The file's path, relative to the workspace root. */
    path: WorkspacePath
  }
).annotate({ description: "Everything to act on or know about one file." })

/** The agent needs only open violations, their guidance and unfinished checks. */
export const ReviewInput = S.Struct({
  files: S.Array(FileFindings),
  guidance: S.Record(WorkspacePath, TraitGuidance)
})

export const forReview = (report: Report): typeof ReviewInput.Type => {
  const files = new Map<
    WorkspacePath,
    { readonly violations: Array<Violation>; readonly incomplete: Array<IncompleteCheck> }
  >()
  const file = (path: WorkspacePath) => files.getOrInsertComputed(path, () => ({ violations: [], incomplete: [] }))
  const guidance: Record<WorkspacePath, TraitGuidance> = {}
  for (const { path, ...check } of report.incomplete) {
    file(path).incomplete.push(check)
  }
  for (const { path, violation } of violations(report)) {
    file(path).violations.push(violation)
    if (Record.has(guidance, violation.trait)) continue
    const trait = report.guidance[violation.trait]
    if (trait !== undefined) guidance[violation.trait] = trait
  }
  return {
    files: Array.flatMap(Array.fromIterable(files), ([path, { violations, incomplete }]): Array<FileFindings> => {
      if (Array.isArrayNonEmpty(violations)) {
        return [{ path, violations, ...(Array.isArrayNonEmpty(incomplete) && { incomplete }) }]
      }
      return Array.isArrayNonEmpty(incomplete) ? [{ path, incomplete }] : []
    }),
    guidance
  }
}
