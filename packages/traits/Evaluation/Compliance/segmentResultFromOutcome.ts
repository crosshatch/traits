import { Effect, Result } from "effect"

import { validScores } from "../../Assessment/SegmentAssessment.ts"
import { invalid, type SegmentResult } from "../../EvaluationResult/SegmentResult.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"

/** Reads the model's answer about a segment. Keep both scores whenever conditional adherence is defined. */
export const segmentResultFromOutcome = Effect.fnUntraced(
  function* (segment: Segment.Segment, outcome: ComplianceDecision.ComplianceOutcome | undefined) {
    if (outcome === undefined || Result.isFailure(outcome)) {
      return invalid
    }
    const { probabilities } = outcome.success
    const location = Segment.location(segment)
    const applicability = yield* ComplianceDecision.applicability(probabilities)
    const adherence = yield* ComplianceDecision.adherence(probabilities)
    if (!validScores(applicability, adherence)) return invalid
    return Result.succeed({
      ...(location !== undefined && { location }),
      applicability,
      ...(adherence !== undefined && { adherence })
    }) satisfies SegmentResult
  },
  Effect.orElseSucceed(() => invalid)
)
