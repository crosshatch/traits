import { Array, Option, Record, Schema as S, Struct } from "effect"

import { type Dismissal, isDismissalValid, type PinnedAssessment } from "../Assessment/index.ts"
import { PositionRange, Threshold, WorkspacePath } from "../schema/index.ts"
import { TraitFiles } from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/index.ts"
import { FileResult } from "./FileResult.ts"
import { assessment, isDismissible } from "./TraitResult.ts"

export type CheckContext = typeof CheckContext.Type
export const CheckContext = S.Struct({
  model: DecisionModelFromString,
  threshold: Threshold.Threshold,
  traits: TraitFiles
})

/** Each selected file's outcomes, including path exclusions for files that were never read. */
export type CheckResult = typeof CheckResult.Type
export const CheckResult = CheckContext.mapFields(
  Struct.assign({
    /** Keyed by workspace-relative input path. */
    files: S.Record(WorkspacePath, FileResult)
  })
).check(
  S.makeFilter(({ threshold, files, traits }) => {
    const paths = new Set(Array.map(traits, ({ pin }) => pin.path))
    for (const file of Record.values(files)) {
      for (const [path, outcome] of Record.toEntries(file.traits)) {
        if (!paths.has(path)) return `Unknown trait path: ${path}.`
        const result = assessment(outcome)
        if (result !== undefined && Array.some(result.segments, (segment) => !isDismissalValid(threshold, segment)))
          return "Only a violating segment can be dismissed."
      }
    }
    return true
  })
)

/** Only completed assessments with stable evidence can be dismissed. */
export const dismissible = (checkResult: CheckResult) => {
  const versions = new Map(Array.map(checkResult.traits, (resolved) => [resolved.pin.path, resolved] as const))
  return (path: WorkspacePath, traitPath: WorkspacePath, location?: PositionRange.PositionRange) => {
    const source = checkResult.files[path]
    const resolved = versions.get(traitPath)
    if (
      source?.digest === undefined ||
      resolved === undefined ||
      !isDismissible(source.traits[resolved.pin.path], resolved.content)
    )
      return undefined
    const outcome = source.traits[resolved.pin.path]
    if (outcome?._tag !== "Assessed") return undefined
    const segment = Array.findFirst(outcome.assessment.segments, (item) =>
      PositionRange.equals(location, item.location)
    )
    // Ordinary assessments defer location matching to the store. A keyed result must stay keyed.
    if (Option.isNone(segment) && Array.some(outcome.assessment.segments, (item) => item.assessmentKey !== undefined))
      return undefined
    const assessmentKey = Option.getOrUndefined(segment)?.assessmentKey
    return { file: { path, digest: source.digest }, trait: resolved.pin, ...(assessmentKey && { assessmentKey }) }
  }
}

/** Reflect only the updates accepted by SQLite in this pass's snapshot. */
export const withDismissals = (
  checkResult: CheckResult,
  accepted: ReadonlyArray<PinnedAssessment<Dismissal>>
): CheckResult => {
  if (accepted.length === 0) return checkResult
  const files = { ...checkResult.files }
  for (const [path, items] of Map.groupBy(accepted, ({ file }) => file.path)) {
    const file = files[path]
    if (file === undefined) continue
    const traits = { ...file.traits }
    for (const [traitPath, dismissals] of Map.groupBy(items, ({ trait }) => trait.path)) {
      const outcome = traits[traitPath]
      if (outcome?._tag !== "Assessed") continue
      const segments = Array.map(outcome.assessment.segments, (segment) => {
        const dismissal = Array.findFirst(
          dismissals,
          ({ value, assessmentKey }) =>
            assessmentKey === segment.assessmentKey && PositionRange.equals(value.location, segment.location)
        ).pipe(Option.getOrUndefined)
        return dismissal === undefined ? segment : { ...segment, dismissed: dismissal.value.reason }
      })
      traits[traitPath] = { ...outcome, assessment: { segments } }
    }
    files[path] = { ...file, traits }
  }
  return { ...checkResult, files }
}
