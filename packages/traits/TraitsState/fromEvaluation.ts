import { Record } from "effect"

import type { Assessment } from "../Assessment/Assessment.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import type { ResolvedTrait, TraitName } from "../Trait/index.ts"
import type { Digest } from "../util/Digest.ts"
import { type FileState, lookup, type TraitsState } from "./TraitsState.ts"

/** Rebuild the cache from the full evaluation, including cache hits. Only referenced digests survive. */
export const fromEvaluation = (evaluation: Evaluation, current: TraitsState | undefined): TraitsState => {
  const reusable = new Map<string, ResolvedTrait>()
  for (const resolved of evaluation.traits) {
    if (resolved.trait.prelude === undefined) reusable.set(resolved.trait.name, resolved)
  }

  const cached = lookup(current, evaluation.evaluator)
  const traits = new Map<TraitName, Digest>()
  const files = new Map<string, FileState>()
  for (const [path, file] of Record.toEntries(evaluation.files)) {
    const assessments = new Map<TraitName, Assessment>()
    for (const [name, outcome] of Record.toEntries(file.traits)) {
      const resolved = reusable.get(name)
      if (resolved === undefined || outcome._tag === "Excluded") continue
      // Another run may have finished this pair since our initial cache read.
      const assessment = outcome._tag === "Assessed" ? outcome.assessment : cached(path, file.digest, resolved)
      if (assessment === undefined) continue
      assessments.set(resolved.trait.name, assessment)
      traits.set(resolved.trait.name, resolved.digest)
    }
    if (assessments.size > 0) {
      files.set(path, { digest: file.digest, traits: Record.fromEntries(assessments) })
    }
  }
  return { evaluator: evaluation.evaluator, traits: Record.fromEntries(traits), files: Record.fromEntries(files) }
}
