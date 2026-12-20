import { Schema as S } from "effect"

import { PositionRangeFromString } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { classify, type Threshold } from "../schema/Threshold.ts"
import { DismissalReason } from "./DismissalReason.ts"

export const validScores = (applicability: Probability, adherence: Probability | undefined) =>
  (applicability === 0) === (adherence === undefined)

/** The model's probabilities for one segment, which may cover the whole file. */
export type SegmentAssessment = typeof SegmentAssessment.Type
export const SegmentAssessment = S.Struct({
  /** Omitted when the segment covers the whole file. */
  location: PositionRangeFromString.pipe(S.optionalKey),
  /** Probability that the trait's subject applies. */
  applicability: Probability,
  /** Conditional probability that the assertion holds. Omitted exactly when applicability is zero. */
  adherence: Probability.pipe(S.optionalKey),
  /** The agent's explanation for accepting this segment despite its score. */
  dismissed: DismissalReason.pipe(S.optionalKey)
})
  .annotate({ description: "The model's probabilities for one segment, which may cover the whole file." })
  .check(
    S.makeFilter(({ applicability, adherence }) => validScores(applicability, adherence), {
      message: "Adherence must be present exactly when applicability is positive."
    })
  )

/** An uncertain subject takes precedence over the conditional assertion score. */
export const verdict = (threshold: Threshold, { applicability, adherence, dismissed }: SegmentAssessment) => {
  const subject = classify(threshold, applicability)
  if (subject === "below") return "not-applicable"
  if (subject === "inconclusive") return "applicability"
  if (adherence === undefined) return "not-applicable"
  const assertion = classify(threshold, adherence)
  if (assertion === "inconclusive") return "adherence"
  if (assertion === "below") return dismissed === undefined ? "violation" : "dismissed"
  return "compliant"
}

export const violates =
  (threshold: Threshold) =>
  (assessment: SegmentAssessment): assessment is SegmentAssessment & { readonly adherence: Probability } =>
    verdict(threshold, assessment) === "violation"
