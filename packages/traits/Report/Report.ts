import { Array, Schema as S } from "effect"

import { IncompleteReason } from "../Evaluation/index.ts"
import { Location } from "../schema/Location.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitGuidance, TraitName } from "../Trait/index.ts"

/** One place where a trait's assertion does not hold. */
export type Violation = typeof Violation.Type
export const Violation = S.Struct({
  trait: TraitName,
  /** Omitted when the violation applies to the whole file. */
  location: Location.pipe(S.optionalKey),
  /** The model's probability that the assertion holds. The closer to the threshold, the less certain the finding. */
  adherence: Probability,
  threshold: Threshold
})

/** A trait whose check of the file could not finish, and why. */
export type IncompleteCheck = typeof IncompleteCheck.Type
export const IncompleteCheck = S.Struct({
  trait: TraitName,
  reason: IncompleteReason
})

/** Everything to act on or know about one file. */
export type FileFindings = typeof FileFindings.Type
export const FileFindings = S.Struct({
  /** The file's path, relative to the workspace root. */
  path: WorkspacePath,
  violations: S.NonEmptyArray(Violation).pipe(S.optionalKey),
  incomplete: S.NonEmptyArray(IncompleteCheck).pipe(S.optionalKey)
}).check(
  S.makeFilter(({ violations, incomplete }) => violations !== undefined || incomplete !== undefined, {
    message: "A file needs at least one violation or incomplete check to be reported."
  })
)

/** The findings of one run, for a person to read or an agent to fix. */
export type Report = typeof Report.Type
export const Report = S.Struct({
  files: S.NonEmptyArray(FileFindings),
  /** Guidance for each violated trait, keyed by trait name. */
  guidance: S.Record(TraitName, TraitGuidance)
})

/** Whether any check could not finish, so the run cannot vouch for what it left out. */
export const hasIncomplete = ({ files }: Report): boolean =>
  Array.some(files, ({ incomplete }) => incomplete !== undefined)

export const hasViolations = ({ files }: Report): boolean =>
  Array.some(files, ({ violations }) => violations !== undefined)

/** Count violations, files with violations, and unfinished checks separately. */
export const counts = (report: Report | undefined) => {
  let violations = 0
  let files = 0
  let incomplete = 0
  for (const file of report?.files ?? []) {
    if (file.violations !== undefined) {
      files++
      violations += file.violations.length
    }
    incomplete += file.incomplete?.length ?? 0
  }
  return { violations, files, incomplete }
}
