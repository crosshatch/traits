import { Array, Record, Schema as S } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/index.ts"
import { atLeastOne, WorkspacePath } from "../schema/index.ts"
import { TraitGuidance } from "../Trait/index.ts"
import { Deviation } from "./Deviation.ts"
import { deviations } from "./Finding.ts"
import type { Report } from "./Report.ts"

/** A trait whose check of the file could not finish, and why. */
export type IncompleteCheck = typeof IncompleteCheck.Type
export const IncompleteCheck = S.Struct({
  trait: WorkspacePath,
  reason: IncompleteAssessmentReason.IncompleteAssessmentReason
})

/** Everything to act on or know about one file. */
export type FileFindings = typeof FileFindings.Type
export const FileFindings = atLeastOne(
  { deviations: S.NonEmptyArray(Deviation), incomplete: S.NonEmptyArray(IncompleteCheck) },
  {
    /** The file's path, relative to the workspace root. */
    path: WorkspacePath
  }
).annotate({ description: "Everything to act on or know about one file." })

/** The agent needs only open deviations, their guidance and unfinished checks. */
export type ReviewInput = typeof ReviewInput.Type
export const ReviewInput = S.Struct({
  files: S.Array(FileFindings),
  guidance: S.Record(WorkspacePath, TraitGuidance)
})

export const forReview = (report: Report): ReviewInput => {
  const files = new Map<
    WorkspacePath,
    { readonly deviations: Array<Deviation>; readonly incomplete: Array<IncompleteCheck> }
  >()
  const file = (path: WorkspacePath) => files.getOrInsertComputed(path, () => ({ deviations: [], incomplete: [] }))
  const guidance: Record<WorkspacePath, TraitGuidance> = {}
  for (const { path, check } of report.incomplete) {
    file(path).incomplete.push(check)
  }
  for (const { path, deviation } of deviations(report)) {
    file(path).deviations.push(deviation)
    if (Record.has(guidance, deviation.trait)) continue
    const trait = report.guidance[deviation.trait]
    if (trait !== undefined) guidance[deviation.trait] = trait
  }
  return {
    files: Array.flatMap(Array.fromIterable(files), ([path, { deviations, incomplete }]): Array<FileFindings> => {
      if (Array.isArrayNonEmpty(deviations)) {
        return [{ path, deviations, ...(Array.isArrayNonEmpty(incomplete) && { incomplete }) }]
      }
      return Array.isArrayNonEmpty(incomplete) ? [{ path, incomplete }] : []
    }),
    guidance
  }
}
