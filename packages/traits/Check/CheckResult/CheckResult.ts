import { Array, Record, Schema as S } from "effect"

import { type Dismissal, isDismissalValid, type PinnedAssessment } from "../../Assessment/index.ts"
import { ModelReferenceFromString } from "../../Provider/index.ts"
import { PositionRange, Threshold, WorkspacePath } from "../../schema/index.ts"
import { Tension } from "../../Tension/Tension.ts"
import { TraitFiles } from "../../Trait/index.ts"
import * as Format from "../../util/Format.ts"
import { FileResult } from "./FileResult.ts"
import { assessment, isDismissible } from "./TraitResult.ts"

/** The decision model, threshold and traits a check ran with. */
export type CheckContext = typeof CheckContext.Type
export const CheckContext = S.Struct({
  model: ModelReferenceFromString,
  threshold: Threshold.Threshold,
  traits: TraitFiles
})

/** Comparisons are independent of file checks, even when no files are selected. */
export const IncompleteComparisons = S.Struct({ unanswered: S.Int.check(S.isGreaterThan(0)) })

/** Each selected file's outcomes, including path exclusions for files that were never read. */
export type CheckResult = typeof CheckResult.Type
export const CheckResult = S.Struct({
  context: CheckContext,
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileResult).annotateKey({ description: "Keyed by workspace-relative input path." }),
  incompleteComparisons: IncompleteComparisons.pipe(S.optionalKey),
  contradictions: S.NonEmptyArray(Tension).pipe(S.optionalKey)
}).check(
  S.makeFilter(
    (checkResult) => {
      const paths = new Set(Array.map(checkResult.context.traits, (trait) => trait.pin.path))
      for (const file of Record.values(checkResult.files)) {
        for (const [path, outcome] of Record.toEntries(file.traits)) {
          if (!paths.has(path)) {
            return `Unknown trait path: ${path}.`
          }
          const result = assessment(outcome)
          if (
            result !== undefined &&
            Array.some(result.segments, (segment) => !isDismissalValid(checkResult.context.threshold, segment))
          ) {
            return "Only a suspicious segment can be dismissed."
          }
        }
      }
      return true
    },
    {
      identifier: "CheckResultConsistency",
      title: "Check result consistency",
      description: "Every outcome names a selected trait, and only suspicious segments carry dismissals."
    }
  )
)

/** Whether any check stopped because the allowance ran out. */
export const hasUnfunded = (checkResult: CheckResult) =>
  Record.some(checkResult.files, (file) =>
    Record.some(file.traits, (result) => result._tag === "Incomplete" && result.reason._tag === "AllowanceExhausted")
  )

/** Names the files left unread for their size and says how to settle each, or undefined when there are none. */
export const oversizedNotice = (checkResult: CheckResult) => {
  const lines = Array.flatMap(Record.toEntries(checkResult.files), ([path, file]) =>
    file.read._tag === "Oversized"
      ? [`${path} (${Format.kibibytes(file.read.bytes)}, over ${Format.kibibytes(file.read.limit)})`]
      : []
  )
  return Array.isArrayNonEmpty(lines)
    ? `Not checked for size: ${Array.join(lines, ", ")}. In traits.json, add each to oversized to check it whatever its size, or to exclude to leave it out.`
    : undefined
}

/** Only completed assessments with stable evidence can be dismissed. */
export const dismissible = (checkResult: CheckResult) => {
  const versions = new Map(Array.map(checkResult.context.traits, (resolved) => [resolved.pin.path, resolved] as const))
  return (path: WorkspacePath, traitPath: WorkspacePath) => {
    const source = checkResult.files[path]
    const resolved = versions.get(traitPath)
    if (
      source?.read._tag !== "Read" ||
      resolved === undefined ||
      !isDismissible(source.traits[resolved.pin.path], resolved.content)
    ) {
      return undefined
    }
    return { file: { path, digest: source.read.digest }, trait: resolved.pin }
  }
}

/** Reflect only the updates accepted by SQLite in this pass's snapshot. */
export const withDismissals = (
  checkResult: CheckResult,
  accepted: ReadonlyArray<PinnedAssessment<Dismissal>>
): CheckResult => {
  if (Array.isReadonlyArrayEmpty(accepted)) {
    return checkResult
  }
  const files = { ...checkResult.files }
  for (const [path, items] of Map.groupBy(accepted, (dismissal) => dismissal.file.path)) {
    const file = files[path]
    if (file === undefined) {
      continue
    }
    const traits = { ...file.traits }
    for (const [traitPath, dismissals] of Map.groupBy(items, (item) => item.trait.path)) {
      const outcome = traits[traitPath]
      if (outcome?._tag !== "Assessed") {
        continue
      }
      const byLocation = PositionRange.index(Array.map(dismissals, (dismissal) => dismissal.value))
      traits[traitPath] = {
        ...outcome,
        assessment: {
          segments: Array.map(outcome.assessment.segments, (segment) => {
            const dismissal = byLocation.get(PositionRange.key(segment.location))
            return dismissal === undefined ? segment : { ...segment, dismissed: dismissal.reason }
          })
        }
      }
    }
    files[path] = { ...file, traits }
  }
  return { ...checkResult, files }
}
