import { Array, Record, Schema as S } from "effect"

import { validDisputes } from "../Assessment/Assessment.ts"
import type { Dispute } from "../Assessment/Dispute.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { ResolvedTrait } from "../Trait/index.ts"
import type { TraitName } from "../Trait/Trait.ts"
import { DecisionModelFromString } from "../TraitsConfig/ModelConfig.ts"
import { FileEvaluation } from "./FileEvaluation.ts"
import { assessment } from "./TraitEvaluation.ts"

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
        if (result !== undefined && !validDisputes(result, threshold))
          return "Only a violating segment can be disputed."
      }
    }
    return true
  })
)

/** Only completed assessments with stable evidence can be disputed. */
export const disputable = (evaluation: Evaluation) => {
  const versions = new Map(Array.map(evaluation.traits, (resolved) => [resolved.trait.name, resolved] as const))
  return (path: WorkspacePath, name: TraitName) => {
    const source = evaluation.files[path]
    const resolved = versions.get(name)
    if (source?.traits[name]?._tag !== "Assessed" || resolved === undefined || resolved.trait.prelude !== undefined)
      return undefined
    return { file: { path, digest: source.digest }, trait: resolved.file }
  }
}

/** Reflect only the updates accepted by SQLite in this pass's snapshot. */
export const withDisputes = (evaluation: Evaluation, accepted: ReadonlyArray<Dispute>): Evaluation => {
  if (accepted.length === 0) return evaluation
  const files = { ...evaluation.files }
  for (const [path, items] of Map.groupBy(accepted, (item) => item.path)) {
    const file = files[path]
    if (file === undefined) continue
    const traits = { ...file.traits }
    for (const [name, disputes] of Map.groupBy(items, (item) => item.trait)) {
      const outcome = traits[name]
      if (outcome?._tag !== "Assessed") continue
      const segments = Array.map(outcome.assessment.segments, (segment) => {
        const dispute = Array.findFirst(disputes, (item) => PositionRange.equivalence(item.location, segment.location))
        return dispute._tag === "Some" ? { ...segment, disputed: dispute.value.reason } : segment
      })
      traits[name] = { ...outcome, assessment: { segments } }
    }
    files[path] = { ...file, traits }
  }
  return { ...evaluation, files }
}
