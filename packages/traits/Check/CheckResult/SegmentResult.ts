import { Effect, pipe, Result, Schema as S } from "effect"

import {
  IncompleteAssessmentReason,
  scoresFromProbabilities,
  type SegmentAssessment,
  SegmentScores
} from "../../Assessment/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type * as ConformanceDecision from "../Conformance/ConformanceDecision.ts"

/** How one trait fared against one segment: the model's assessment, or why there is none. */
export type SegmentResult = Result.Result<SegmentAssessment, IncompleteAssessmentReason.IncompleteAssessmentReason>

/** The model gave no answer that can be read. */
export const invalid: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})
)

/** Nothing was asked, because the allowance had run out. */
export const allowanceExhausted: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
)

export const unavailable: SegmentResult = Result.fail(
  IncompleteAssessmentReason.IncompleteAssessmentReason.cases.ModelUnavailable.make({})
)

/** Reads the model's answer about a segment, or why it has none. Keep both scores whenever conditional conformance is defined. */
export const fromOutcome = Effect.fnUntraced(function* (
  segment: Segment.Segment,
  outcome: ConformanceDecision.ConformanceOutcome
) {
  if (Result.isFailure(outcome)) {
    const failure = outcome.failure
    return Result.fail(
      failure._tag === "AiError"
        ? IncompleteAssessmentReason.fromAiReason(failure.reason)
        : IncompleteAssessmentReason.IncompleteAssessmentReason.cases.InvalidModelResponse.make({})
    ) satisfies SegmentResult
  }
  const location = Segment.location(segment)
  return yield* pipe(
    outcome.success.probabilities,
    scoresFromProbabilities,
    S.decodeEffect(SegmentScores),
    Effect.map((scores) => Result.succeed({ ...(location && { location }), scores }) satisfies SegmentResult)
  )
})
