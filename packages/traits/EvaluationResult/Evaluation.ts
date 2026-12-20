import { Array, Record, Schema as S } from "effect"

import { isDismissalValid } from "../Assessment/Assessment.ts"
import type { Dismissal } from "../Assessment/Dismissal.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { ResolvedTrait } from "../Trait/index.ts"
import type { TraitName } from "../Trait/Trait.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import { FileEvaluation } from "./FileEvaluation.ts"
import { assessment, isDismissible } from "./TraitEvaluation.ts"

/** The outcome of one run: every selected file against every selected trait that has an assertion, apart from the files that the path patterns of every such trait rule out, which are not read. */
export type Evaluation = typeof Evaluation.Type
export const Evaluation = S.Struct({
  model: DecisionModelFromString,
  threshold: Threshold,
  traits: S.Array(ResolvedTrait),
  /** Keyed by workspace-relative input path. */
  files: S.Record(WorkspacePath, FileEvaluation)
}).check(
  S.makeFilter(({ threshold, files }) => {
    for (const file of Record.values(files)) {
      for (const outcome of Record.values(file.traits)) {
        const result = assessment(outcome)
        if (result !== undefined && Array.some(result.segments, (segment) => !isDismissalValid(threshold, segment)))
          return "Only a violating segment can be dismissed."
      }
    }
    return true
  })
)

/** Only completed assessments with stable evidence can be dismissed. */
export const dismissible = (evaluation: Evaluation) => {
  const versions = new Map(Array.map(evaluation.traits, (resolved) => [resolved.trait.name, resolved] as const))
  return (path: WorkspacePath, name: TraitName) => {
    const source = evaluation.files[path]
    const resolved = versions.get(name)
    if (source === undefined || resolved === undefined || !isDismissible(source.traits[name], resolved.trait))
      return undefined
    return { file: { path, digest: source.digest }, trait: resolved.file }
  }
}

/** Reflect only the updates accepted by SQLite in this pass's snapshot. */
export const withDismissals = (evaluation: Evaluation, accepted: ReadonlyArray<Dismissal>): Evaluation => {
  if (accepted.length === 0) return evaluation
  const files = { ...evaluation.files }
  for (const [path, items] of Map.groupBy(accepted, (item) => item.path)) {
    const file = files[path]
    if (file === undefined) continue
    const traits = { ...file.traits }
    for (const [name, dismissals] of Map.groupBy(items, (item) => item.trait)) {
      const outcome = traits[name]
      if (outcome?._tag !== "Assessed") continue
      const segments = Array.map(outcome.assessment.segments, (segment) => {
        const dismissal = Array.findFirst(dismissals, (item) =>
          PositionRange.equivalence(item.location, segment.location)
        )
        return dismissal._tag === "Some" ? { ...segment, dismissed: dismissal.value.reason } : segment
      })
      traits[name] = { ...outcome, assessment: { segments } }
    }
    files[path] = { ...file, traits }
  }
  return { ...evaluation, files }
}
