import { Effect, pipe, Result, Schema as S } from "effect"

import { IncompleteAssessmentReason, scoresFromProbabilities, SegmentScores } from "../../Assessment/index.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type { SegmentResult } from "../CheckResult/SegmentResult.ts"
import type * as ConformanceDecision from "./ConformanceDecision.ts"

/** Reads the model's answer about a segment, or why it has none. Keep both scores whenever conditional conformance is defined. */
export const segmentResultFromOutcome = Effect.fnUntraced(function* (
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
  const scores = yield* pipe(outcome.success.probabilities, scoresFromProbabilities, S.decodeEffect(SegmentScores))
  const location = Segment.location(segment)
  return Result.succeed({ ...(location && { location }), scores }) satisfies SegmentResult
})
