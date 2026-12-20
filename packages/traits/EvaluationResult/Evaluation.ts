import { Array, Option, Record, Schema as S, Struct } from "effect"

import { isDismissalValid, type PinnedAssessment } from "../Assessment/Assessment.ts"
import type { Dismissal } from "../Assessment/Dismissal.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { TraitFiles } from "../Trait/index.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import { FileEvaluation } from "./FileEvaluation.ts"
import { assessment, isDismissible } from "./TraitEvaluation.ts"

export type EvaluationContext = typeof EvaluationContext.Type
export const EvaluationContext = S.Struct({
  model: DecisionModelFromString,
  threshold: Threshold,
  traits: TraitFiles
})

/** Each selected file's outcomes, including path exclusions for files that were never read. */
export type Evaluation = typeof Evaluation.Type
export const Evaluation = EvaluationContext.mapFields(
  Struct.assign({
    /** Keyed by workspace-relative input path. */
    files: S.Record(WorkspacePath, FileEvaluation)
  })
).check(
  S.makeFilter(({ threshold, files, traits }) => {
    const paths = new Set(Array.map(traits, ({ file }) => file.path))
    if (paths.size !== traits.length) return "Each trait file must have a unique path."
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
export const dismissible = <K>(evaluation: Evaluation, key: (trait: Evaluation["traits"][number]) => K) => {
  const versions = new Map(Array.map(evaluation.traits, (resolved) => [key(resolved), resolved] as const))
  return (path: WorkspacePath, id: K) => {
    const source = evaluation.files[path]
    const resolved = versions.get(id)
    if (
      source?.digest === undefined ||
      resolved === undefined ||
      !isDismissible(source.traits[resolved.file.path], resolved.content)
    )
      return undefined
    return { file: { path, digest: source.digest }, trait: resolved.file }
  }
}

/** Reflect only the updates accepted by SQLite in this pass's snapshot. */
export const withDismissals = (
  evaluation: Evaluation,
  accepted: ReadonlyArray<PinnedAssessment<Dismissal>>
): Evaluation => {
  if (accepted.length === 0) return evaluation
  const files = { ...evaluation.files }
  for (const [path, items] of Map.groupBy(accepted, ({ file }) => file.path)) {
    const file = files[path]
    if (file === undefined) continue
    const traits = { ...file.traits }
    for (const [traitPath, dismissals] of Map.groupBy(items, ({ trait }) => trait.path)) {
      const outcome = traits[traitPath]
      if (outcome?._tag !== "Assessed") continue
      const segments = Array.map(outcome.assessment.segments, (segment) => {
        const dismissal = Array.findFirst(dismissals, ({ value }) =>
          PositionRange.equivalence(value.location, segment.location)
        ).pipe(Option.getOrUndefined)
        return dismissal === undefined ? segment : { ...segment, dismissed: dismissal.value.reason }
      })
      traits[traitPath] = { ...outcome, assessment: { segments } }
    }
    files[path] = { ...file, traits }
  }
  return { ...evaluation, files }
}
