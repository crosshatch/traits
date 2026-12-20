import { Schema as S } from "effect"

import { ComplianceProbabilities } from "../Evaluation/Compliance/ComplianceDecision.ts"
import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { classify, type Threshold } from "../schema/Threshold.ts"
import { DismissalReason } from "./DismissalReason.ts"

export type SegmentScores = typeof SegmentScores.Type
export const SegmentScores = S.Struct({
  probabilities: ComplianceProbabilities,
  /** Probability that the trait's subject applies. */
  applicability: Probability,
  /** Conditional probability that the assertion holds. Omitted exactly when applicability is zero. */
  adherence: Probability.pipe(S.optionalKey)
}).check(
  S.makeFilter(({ applicability, adherence }) => (applicability === 0) === (adherence === undefined), {
    message: "Adherence must be present exactly when applicability is positive."
  })
)

/** Derive both scores from the same three probabilities for live and cached decisions. */
export const scoresFromProbabilities = (probabilities: ComplianceProbabilities) => {
  const applicability = 1 - probabilities["not-applicable"]
  const applicable = probabilities.compliant + probabilities.violation
  return {
    probabilities,
    applicability,
    ...(applicable !== 0 && { adherence: probabilities.compliant / applicable })
  }
}

/** The model's probabilities for one segment, which may cover the whole file. */
export type SegmentAssessment = typeof SegmentAssessment.Type
export const SegmentAssessment = S.Struct({
  scores: SegmentScores,
  /** Omitted when the segment covers the whole file. */
  location: PositionRangeFromString.pipe(S.optionalKey),
  /** The agent's explanation for accepting this segment despite its score. */
  dismissed: DismissalReason.pipe(S.optionalKey)
}).annotate({ description: "The model's probabilities for one segment, which may cover the whole file." })

/** An uncertain subject takes precedence over the conditional assertion score. */
export const verdict = (
  threshold: Threshold,
  { scores: { applicability, adherence }, dismissed }: SegmentAssessment
) => {
  const subject = classify(threshold, applicability)
  if (subject === "below") return { _tag: "NotApplicable" } as const
  if (subject === "inconclusive") return { _tag: "Inconclusive", reason: "applicability" } as const
  if (adherence === undefined) return { _tag: "NotApplicable" } as const
  const assertion = classify(threshold, adherence)
  if (assertion === "inconclusive") return { _tag: "Inconclusive", reason: "adherence" } as const
  if (assertion === "below") {
    if (dismissed !== undefined) return { _tag: "Dismissed", reason: dismissed } as const
    return { _tag: "Violation" } as const
  }
  return { _tag: "Compliant" } as const
}

export const violates =
  (threshold: Threshold) =>
  (
    assessment: SegmentAssessment
  ): assessment is SegmentAssessment & { readonly scores: SegmentScores & { readonly adherence: Probability } } =>
    verdict(threshold, assessment)._tag === "Violation"
