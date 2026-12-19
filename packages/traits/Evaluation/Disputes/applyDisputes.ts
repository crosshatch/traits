import { Array, Effect, Record, Struct } from "effect"

import * as Assessment from "../../Assessment/Assessment.ts"
import type { Dispute } from "../../Assessment/Dispute.ts"
import type { Evaluation } from "../../EvaluationResult/Evaluation.ts"
import * as TraitsState from "../../TraitsState/index.ts"

/** Applies disputes to the original snapshot without rerunning preludes or retrying incomplete checks. */
export const applyDisputes = Effect.fn("Evaluation.applyDisputes")(function* (
  before: Evaluation,
  disputes: ReadonlyArray<Dispute>
) {
  const accepted: Array<Dispute> = []
  if (disputes.length === 0) return { evaluation: before, accepted }
  const evaluation = Struct.evolve(before, {
    files: Record.map((file, path) =>
      Struct.evolve(file, {
        traits: Record.map((outcome, name) => {
          const apply = (assessment: Assessment.Assessment) => {
            const result = Assessment.applyDisputes(assessment, before.threshold, disputes, path, name)
            accepted.push(...result.accepted)
            return result.assessment
          }
          return Struct.evolve(outcome, { assessment: apply, partial: apply })
        })
      })
    )
  })
  const versions = new Map(Array.map(before.traits, (resolved) => [resolved.trait.name, resolved] as const))
  const cacheable = Array.flatMap(accepted, (dispute) => {
    const file = before.files[dispute.path]
    const version = versions.get(dispute.trait)
    if (
      file?.traits[dispute.trait]?._tag !== "Assessed" ||
      version === undefined ||
      version.trait.prelude !== undefined
    )
      return []
    return [{ dispute, fileDigest: file.digest, traitDigest: version.digest }]
  })
  if (cacheable.length > 0) {
    const store = yield* TraitsState.TraitsStateStore
    yield* store.update(
      (current) => TraitsState.applyDisputes(current, before.model, cacheable, before.threshold).state
    )
  }
  return { evaluation, accepted }
})
