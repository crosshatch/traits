import { Array, Record, Schema as S } from "effect"

import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitGuidance, TraitName } from "../Trait/index.ts"
import { violations } from "./Finding.ts"
import type { Report } from "./Report.ts"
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

/** The agent needs only open violations, their guidance and unfinished checks. */
export const ReviewInput = S.Struct({
  files: S.Array(FileFindings),
  guidance: S.Record(TraitName, TraitGuidance)
})

export const forReview = (report: Report): typeof ReviewInput.Type => {
  const files = new Map<
    WorkspacePath,
    {
      readonly path: WorkspacePath
      readonly incomplete?: Array.NonEmptyArray<IncompleteCheck>
      readonly violations?: Array.NonEmptyArray<Violation>
    }
  >()
  const guidance: Record<TraitName, TraitGuidance> = {}
  for (const { path, ...check } of report.incomplete) {
    const file = files.get(path)
    if (file?.incomplete !== undefined) file.incomplete.push(check)
    else files.set(path, { path, incomplete: [check] })
  }
  for (const { path, violation } of violations(report)) {
    const file = files.get(path)
    if (file?.violations !== undefined) file.violations.push(violation)
    else files.set(path, { ...file, path, violations: [violation] })
    if (Record.has(guidance, violation.trait)) continue
    const trait = report.guidance[violation.trait]
    if (trait !== undefined) guidance[violation.trait] = TraitGuidance.make(trait)
  }
  return { files: Array.fromIterable(files.values()), guidance }
}
