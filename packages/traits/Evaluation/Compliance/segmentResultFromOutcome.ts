import { Effect, pipe, Result, Schema as S } from "effect"

import { scoresFromProbabilities, SegmentScores } from "../../Assessment/SegmentAssessment.ts"
import { invalid, type SegmentResult } from "../../EvaluationResult/SegmentResult.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type * as ComplianceDecision from "./ComplianceDecision.ts"

/** Reads the model's answer about a segment. Keep both scores whenever conditional adherence is defined. */
export const segmentResultFromOutcome = Effect.fnUntraced(function* (
  segment: Segment.Segment,
  outcome: ComplianceDecision.ComplianceOutcome | undefined
) {
  if (outcome === undefined || Result.isFailure(outcome)) return invalid
  const scores = yield* pipe(outcome.success.probabilities, scoresFromProbabilities, S.decodeEffect(SegmentScores))
  const location = Segment.location(segment)
  return Result.succeed({ ...(location && { location }), scores }) satisfies SegmentResult
})
