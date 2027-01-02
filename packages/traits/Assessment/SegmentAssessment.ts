import * as Number from "effect/Number"
import * as S from "effect/Schema"

import { Threshold, PositionRange, Probability, Reason } from "../schema/index.ts"
import { ConformanceProbabilities } from "./ConformanceProbabilities.ts"
import { Verdict } from "./Verdict.ts"

/** The decision model's scores for one segment against one trait. */
export type SegmentScores = typeof SegmentScores.Type
export const SegmentScores = S.Struct({
  probabilities: ConformanceProbabilities,
  /** Probability that the trait's subject applies. */
  applicability: Probability.annotateKey({ description: "Probability that the trait's subject applies." }),
  /** Conditional probability that the assertion holds. Omitted exactly when applicability is zero. */
  conformance: Probability.annotateKey({
    description: "Conditional probability that the assertion holds. Omitted exactly when applicability is zero."
  }).pipe(S.optionalKey)
}).check(
  S.makeFilter((scores) => (scores.applicability === 0) === (scores.conformance === undefined), {
    identifier: "ConformanceWhenApplicable",
    title: "Conformance when applicable",
    description: "Conformance is scored exactly when the trait applies to the segment.",
    message: "Conformance must be present exactly when applicability is positive."
  })
)

/** Names both scores, rounded to four decimals for reading. Verdicts use the exact ones. */
export const renderScores = ({ applicability, conformance }: SegmentScores) =>
  `applicability ${Number.round(applicability, 4)}${conformance === undefined ? "" : `, conformance ${Number.round(conformance, 4)}`}`

/** Derive both scores from the same three probabilities for live and cached decisions. */
export const scoresFromProbabilities = (probabilities: ConformanceProbabilities) => {
  const applicable = probabilities.conforming + probabilities.violating
  // Settled distributions can sum to slightly more or less than one.
  const total = applicable + probabilities["not-applicable"]
  return S.decodeEffect(SegmentScores)({
    probabilities,
    applicability: applicable / total,
    ...(applicable !== 0 && { conformance: probabilities.conforming / applicable })
  })
}

/** The model's probabilities for one segment, which may cover the whole file. */
export type SegmentAssessment = typeof SegmentAssessment.Type
export const SegmentAssessment = S.Struct({
  scores: SegmentScores,
  /** Omitted when the segment covers the whole file. */
  location: PositionRange.PositionRangeFromString.annotateKey({
    description: "Omitted when the segment covers the whole file."
  }).pipe(S.optionalKey),
  /** The agent's explanation for dismissing this segment as a false positive. */
  dismissed: Reason.annotateKey({
    description: "The agent's explanation for dismissing this segment as a false positive."
  }).pipe(S.optionalKey)
}).annotate({ description: "The model's probabilities for one segment, which may cover the whole file." })

/** An uncertain subject takes precedence over the conditional assertion score. */
export const verdict = (threshold: Threshold.Threshold, { scores, dismissed }: SegmentAssessment) => {
  const subject = Threshold.classify(threshold, scores.applicability)
  if (subject === "below") {
    return Verdict.cases.NotApplicable.make({})
  }
  if (subject === "uncertain") {
    return Verdict.cases.Uncertain.make({ reason: "applicability" })
  }
  if (scores.conformance === undefined) {
    return Verdict.cases.NotApplicable.make({})
  }
  const assertion = Threshold.classify(threshold, scores.conformance)
  if (assertion === "uncertain") {
    return Verdict.cases.Uncertain.make({ reason: "conformance" })
  }
  if (assertion === "below") {
    if (dismissed !== undefined) {
      return Verdict.cases.Dismissed.make({ reason: dismissed })
    }
    return Verdict.cases.Suspicion.make({})
  }
  return Verdict.cases.Conforming.make({})
}

export const isSuspicious = (threshold: Threshold.Threshold) => (assessment: SegmentAssessment) =>
  verdict(threshold, assessment)._tag === "Suspicion"

/** Only a suspicion under the current threshold can carry a saved dismissal. */
export const applyDismissal = (params: {
  readonly threshold: Threshold.Threshold
  readonly segment: SegmentAssessment
  readonly reason: Reason
}): SegmentAssessment =>
  isSuspicious(params.threshold)(params.segment) ? { ...params.segment, dismissed: params.reason } : params.segment

export const isDismissalValid = (threshold: Threshold.Threshold, segment: SegmentAssessment) =>
  segment.dismissed === undefined || verdict(threshold, segment)._tag === "Dismissed"
