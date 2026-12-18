import { Schema as S } from "effect"

import { LocationFromString } from "../schema/Location.ts"
import { Probability } from "../schema/Probability.ts"
import type { Threshold } from "../schema/Threshold.ts"
import { DisputeReason } from "./DisputeReason.ts"

/** The model's probabilities for one segment, which may cover the whole file. */
export type SegmentAssessment = typeof SegmentAssessment.Type
export const SegmentAssessment = S.Struct({
  /** Omitted when the segment covers the whole file. */
  location: LocationFromString.pipe(S.optionalKey),
  /** Probability that the trait's subject applies. Omitted when the trait applies unconditionally. */
  applicability: Probability.pipe(S.optionalKey),
  /** Probability that the assertion holds. Present exactly when the trait applies. */
  adherence: Probability.pipe(S.optionalKey),
  /** The agent's explanation for accepting this segment despite its score. */
  disputed: DisputeReason.pipe(S.optionalKey)
})

/** Whether the trait applies to the segment at the given cutoff. */
export const applies =
  (threshold: Threshold) =>
  ({ applicability }: SegmentAssessment): boolean =>
    applicability === undefined || applicability >= threshold

/** Whether the segment violates the assertion at the given cutoff. */
export const violates =
  (threshold: Threshold) =>
  (assessment: SegmentAssessment): assessment is SegmentAssessment & { readonly adherence: Probability } =>
    assessment.disputed === undefined && assessment.adherence !== undefined && assessment.adherence < threshold
