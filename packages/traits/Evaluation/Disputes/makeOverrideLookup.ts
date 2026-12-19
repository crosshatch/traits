import { Array } from "effect"

import * as Assessment from "../../Assessment/Assessment.ts"
import type { Dispute } from "../../Assessment/Dispute.ts"
import type { Evaluation } from "../../EvaluationResult/Evaluation.ts"
import * as TraitEvaluation from "../../EvaluationResult/TraitEvaluation.ts"
import type { Threshold } from "../../schema/Threshold.ts"
import type { WorkspacePath } from "../../schema/WorkspacePath.ts"
import type { ResolvedTrait } from "../../Trait/index.ts"
import type { Digest } from "../../util/Digest.ts"

/** An ID refers to an original finding, never to new code at the same coordinates. */
export const makeOverrideLookup = (before: Evaluation, disputes: ReadonlyArray<Dispute>) => {
  const versions = new Map(Array.map(before.traits, ({ trait, digest }) => [trait.name, digest] as const))
  return (path: WorkspacePath, digest: Digest, resolved: ResolvedTrait, threshold: Threshold) => {
    const name = resolved.trait.name
    const file = before.files[path]
    if (file?.digest !== digest || versions.get(name) !== resolved.digest) return undefined
    const outcome = file.traits[name]
    const assessment = TraitEvaluation.assessment(outcome)
    if (assessment === undefined) return undefined
    const updated = Assessment.applyDisputes(
      Assessment.reinterpret(assessment, threshold),
      threshold,
      disputes,
      path,
      name
    )
    if (updated.accepted.length === 0) return undefined
    return { complete: outcome?._tag === "Assessed", ...updated }
  }
}
