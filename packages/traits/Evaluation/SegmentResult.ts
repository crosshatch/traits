import { Effect, Match, Result } from "effect"
import type { AiError } from "effect/ai"

import * as ComplianceDecision from "../Decisions/Compliance/ComplianceDecision.ts"
import type { Threshold } from "../schema/Threshold.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { IncompleteReason } from "./IncompleteReason.ts"
import type { SegmentAssessment } from "./SegmentAssessment.ts"

/** How one trait fared against one segment: the model's assessment, or why there is none. */
export type SegmentResult = Result.Result<SegmentAssessment, IncompleteReason>

/** The model gave no answer that can be read. */
export const invalid: SegmentResult = Result.fail(IncompleteReason.cases.InvalidModelResponse.make({}))

/** Nothing was asked, because the budget had run out. */
export const budgetExhausted: SegmentResult = Result.fail(IncompleteReason.cases.BudgetExhausted.make({}))

/** Nothing could be asked, or the provider gave no answer. */
export const unavailable: SegmentResult = Result.fail(IncompleteReason.cases.ModelUnavailable.make({}))

const rejected: SegmentResult = Result.fail(IncompleteReason.cases.RequestRejected.make({}))

export const fromAiError = ({ reason }: AiError.AiError): SegmentResult =>
  Match.value(reason).pipe(
    Match.tags({
      InvalidResponseError: () => invalid,
      InvalidOutputError: () => invalid,
      RateLimitError: () => Result.fail(IncompleteReason.cases.ModelRateLimited.make({})),
      InvalidRequestError: () => rejected,
      InvalidUserInputError: () => rejected,
      ContentPolicyError: () => rejected
    }),
    Match.orElse(() => unavailable)
  )

/** Reads the model's answer about a segment. Adherence is kept only when the trait applies at the threshold. */
export const fromOutcome = Effect.fnUntraced(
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
