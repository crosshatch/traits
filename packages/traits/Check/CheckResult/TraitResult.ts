import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as S from "effect/Schema"

import { Assessment, IncompleteAssessmentReason } from "../../Assessment/index.ts"
import type { Trait } from "../../Trait/index.ts"
import type { SegmentResult } from "./SegmentResult.ts"

/** What ruled a file out of a trait's check: its path patterns, its content (which the content patterns rule out, or which is not text), this version's place in the baseline, or a size over the limit that the oversized setting does not allow. */
export type ExclusionCause = typeof ExclusionCause.Type
export const ExclusionCause = S.Literals(["path", "content", "baseline", "size"])

/** The outcome of checking one trait against one file. */
export type TraitResult = typeof TraitResult.Type
export const TraitResult = S.TaggedUnion({
  /** The trait's path or content patterns rule the file out, this version of the file is in the baseline, or the file is oversized. Each counts as a pass. */
  Excluded: { by: ExclusionCause },
  /** Every segment was assessed. */
  Assessed: { assessment: Assessment },
  /** The trait contradicts another trait, so it is not assessed until the two are reconciled. */
  Contradicting: {},
  /** The assessment could not finish. Segments assessed before it stopped keep their findings. */
  Incomplete: { reason: IncompleteAssessmentReason.IncompleteAssessmentReason, partial: Assessment.pipe(S.optionalKey) }
})

export const isDismissible = (outcome: TraitResult | undefined, trait: Trait) =>
  outcome?._tag === "Assessed" && trait.prelude === undefined

export const assessment = (outcome: TraitResult | undefined) =>
  Match.value(outcome).pipe(
    Match.when({ _tag: "Assessed" }, (result) => result.assessment),
    Match.when({ _tag: "Incomplete" }, (result) => result.partial),
    Match.orElse(() => undefined)
  )

/** Folds a trait's results for every segment of a file: assessed when all succeeded, otherwise incomplete for the first reason. */
export const fromSegmentResults = (results: ReadonlyArray<SegmentResult>): TraitResult => {
  const failures = Array.getFailures(results)
  const successes = Array.getSuccesses(results)
  const assessment = Array.isArrayNonEmpty(successes) ? { segments: successes } : undefined
  return Array.isArrayNonEmpty(failures) || assessment === undefined
    ? TraitResult.cases.Incomplete.make({
        reason:
          failures[0] ?? IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({}),
        ...(assessment && { partial: assessment })
      })
    : TraitResult.cases.Assessed.make({ assessment })
}
