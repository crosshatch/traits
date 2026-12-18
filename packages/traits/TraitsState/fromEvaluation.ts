import { Record } from "effect"

import type { Assessment } from "../Assessment/Assessment.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import type { ResolvedTrait, TraitName } from "../Trait/index.ts"
import type { Digest } from "../util/Digest.ts"
import * as TraitsState from "./TraitsState.ts"

/** Rebuild the cache from the full evaluation, including cache hits. Only referenced digests survive. */
export const fromEvaluation = (
  evaluation: Evaluation,
  current: TraitsState.TraitsState | undefined
): TraitsState.TraitsState => {
  const reusable = new Map<string, ResolvedTrait>()
  for (const resolved of evaluation.traits) {
    if (resolved.trait.prelude === undefined) reusable.set(resolved.trait.name, resolved)
  }

  const cached = TraitsState.lookup(current, evaluation.model, evaluation.threshold)
  const traits = Record.empty<TraitName, Digest>()
  const files = Record.empty<string, TraitsState.FileState>()
  for (const [path, file] of Record.toEntries(evaluation.files)) {
    const assessments = Record.empty<TraitName, Assessment>()
    for (const [name, outcome] of Record.toEntries(file.traits)) {
      const resolved = reusable.get(name)
      if (resolved === undefined || outcome._tag === "Excluded") continue
      // Another run may have finished this pair since our initial cache read.
      const assessment = outcome._tag === "Assessed" ? outcome.assessment : cached(path, file.digest, resolved)
      if (assessment === undefined) continue
      assessments[name] = assessment
      traits[name] = resolved.digest
    }
    if (!Record.isEmptyRecord(assessments)) {
      Record.assignProperty(files, path, { digest: file.digest, traits: assessments })
    }
  }
  return {
    model: evaluation.model,
    threshold: evaluation.threshold,
    traits,
    files
  }
}
