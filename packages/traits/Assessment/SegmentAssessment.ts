import { Schema as S } from "effect"

import { ComplianceProbabilities } from "../Evaluation/Compliance/ComplianceDecision.ts"
import { Verdict } from "../Report/Verdict.ts"
import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { Reason } from "../schema/Reason.ts"
import { classify, type Threshold } from "../schema/Threshold.ts"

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
  const applicable = probabilities.compliant + probabilities.violation
  // Settled distributions can sum to slightly more or less than one.
  const total = applicable + probabilities["not-applicable"]
  return {
    probabilities,
    applicability: applicable / total,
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
  dismissed: Reason.pipe(S.optionalKey)
}).annotate({ description: "The model's probabilities for one segment, which may cover the whole file." })

/** An uncertain subject takes precedence over the conditional assertion score. */
export const verdict = (
  threshold: Threshold,
  { scores: { applicability, adherence }, dismissed }: SegmentAssessment
) => {
  const subject = classify(threshold, applicability)
  if (subject === "below") return Verdict.cases.NotApplicable.make({})
  if (subject === "inconclusive") return Verdict.cases.Inconclusive.make({ reason: "applicability" })
  if (adherence === undefined) return Verdict.cases.NotApplicable.make({})
  const assertion = classify(threshold, adherence)
  if (assertion === "inconclusive") return Verdict.cases.Inconclusive.make({ reason: "adherence" })
  if (assertion === "below") {
    if (dismissed !== undefined) return Verdict.cases.Dismissed.make({ reason: dismissed })
    return { _tag: "Violation" } as const
  }
  return Verdict.cases.Compliant.make({})
}

export const violates =
  (threshold: Threshold) =>
  (
    assessment: SegmentAssessment
  ): assessment is SegmentAssessment & { readonly scores: SegmentScores & { readonly adherence: Probability } } =>
    verdict(threshold, assessment)._tag === "Violation"
