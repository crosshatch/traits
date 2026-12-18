import { Effect, Result } from "effect"

import { invalid, type SegmentResult } from "../../EvaluationResult/SegmentResult.ts"
import type { Threshold } from "../../schema/Threshold.ts"
import * as Segment from "../../Segmentation/Segment.ts"
import * as ComplianceDecision from "./ComplianceDecision.ts"

/** Reads the model's answer about a segment. Adherence is kept only when the trait applies at the threshold. */
export const segmentResultFromOutcome = Effect.fnUntraced(
  function* (
    segment: Segment.Segment,
    outcome: ComplianceDecision.ComplianceOutcome | undefined,
    threshold: Threshold
  ) {
    if (outcome === undefined || Result.isFailure(outcome)) {
      return invalid
    }
    const { probabilities } = outcome.success
    const location = Segment.location(segment)
    const applicability = yield* ComplianceDecision.applicability(probabilities)
    const adherence = applicability >= threshold ? yield* ComplianceDecision.adherence(probabilities) : undefined
    return Result.succeed({
      ...(location !== undefined && { location }),
      applicability,
      ...(adherence !== undefined && { adherence })
    }) satisfies SegmentResult
  },
  Effect.orElseSucceed(() => invalid)
)
