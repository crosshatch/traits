import { Result, Schema as S } from "effect"

import { scoresFromProbabilities, SegmentScores } from "../../Assessment/SegmentAssessment.ts"
import { invalid, type SegmentResult } from "../../EvaluationResult/SegmentResult.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import type * as ComplianceDecision from "./ComplianceDecision.ts"

/** Reads the model's answer about a segment. Keep both scores whenever conditional adherence is defined. */
export const segmentResultFromOutcome = (
  segment: Segment.Segment,
  outcome: ComplianceDecision.ComplianceOutcome | undefined
): SegmentResult => {
  if (outcome === undefined || Result.isFailure(outcome)) return invalid
  const scores = scoresFromProbabilities(outcome.success.probabilities)
  if (!S.is(SegmentScores)(scores)) return invalid
  const location = Segment.location(segment)
  return Result.succeed({ ...(location !== undefined && { location }), scores })
}
