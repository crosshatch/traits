import { Array, Match, Schema as S } from "effect"

import { Assessment } from "../Assessment/Assessment.ts"
import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import type { Trait } from "../Trait/index.ts"
import type { SegmentResult } from "./SegmentResult.ts"

/** The outcome of evaluating one trait against one file. */
export type TraitEvaluation = typeof TraitEvaluation.Type
export const TraitEvaluation = S.TaggedUnion({
  /** A filter miss: the trait's path or content patterns rule the file out, which counts as a pass. */
  Excluded: { by: S.Literals(["path", "content"]) },
  /** Every segment was assessed. */
  Assessed: { assessment: Assessment },
  /** The assessment could not finish. Segments assessed before it stopped keep their findings. */
  Incomplete: { reason: IncompleteAssessmentReason, partial: Assessment.pipe(S.optionalKey) }
})

export const isDismissible = (outcome: TraitEvaluation | undefined, trait: Trait) =>
  outcome?._tag === "Assessed" && trait.prelude === undefined

export const assessment = (outcome: TraitEvaluation | undefined) =>
  Match.value(outcome).pipe(
    Match.when({ _tag: "Assessed" }, ({ assessment }) => assessment),
    Match.when({ _tag: "Incomplete" }, ({ partial }) => partial),
    Match.orElse(() => undefined)
  )

/** Folds a trait's results for every segment of a file: assessed when all succeeded, otherwise incomplete for the first reason. */
export const fromSegmentResults = (results: ReadonlyArray<SegmentResult>): TraitEvaluation => {
  const failures = Array.getFailures(results)
  const successes = Array.getSuccesses(results)
  const assessment = Array.isArrayNonEmpty(successes) ? { segments: successes } : undefined
  return Array.isArrayNonEmpty(failures) || assessment === undefined
    ? TraitEvaluation.cases.Incomplete.make({
        reason: failures[0] ?? IncompleteAssessmentReason.cases.InvalidModelResponse.make({}),
        ...(assessment && { partial: assessment })
      })
    : TraitEvaluation.cases.Assessed.make({ assessment })
}
