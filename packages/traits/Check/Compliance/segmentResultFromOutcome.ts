import { Effect, pipe, Result, Schema as S } from "effect"

import { scoresFromProbabilities, SegmentScores } from "../../Assessment/index.ts"
import type { SegmentResult } from "../../CheckResult/SegmentResult.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type * as ComplianceDecision from "./ComplianceDecision.ts"

/** Reads the model's answer about a segment, or why it has none. Keep both scores whenever conditional adherence is defined. */
export const segmentResultFromOutcome = Effect.fnUntraced(function* (
  segment: Segment.Segment,
  outcome: ComplianceDecision.ComplianceOutcome
) {
  if (Result.isFailure(outcome)) return Result.fail(outcome.failure) satisfies SegmentResult
  const scores = yield* pipe(outcome.success.probabilities, scoresFromProbabilities, S.decodeEffect(SegmentScores))
  const location = Segment.location(segment)
  const { assessmentKey, dismissed } = outcome.success
  return Result.succeed({
    ...(location && { location }),
    scores,
    ...(assessmentKey && { assessmentKey }),
    ...(dismissed && { dismissed })
  }) satisfies SegmentResult
})
