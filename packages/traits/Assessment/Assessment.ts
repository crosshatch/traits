import { Array, Schema as S } from "effect"

import type { Threshold } from "../schema/Threshold.ts"
import { SegmentAssessment, verdict } from "./SegmentAssessment.ts"

const isDisputeValid = (threshold: Threshold, segment: SegmentAssessment) =>
  segment.disputed === undefined || verdict(threshold, segment) === "disputed"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  segments: S.NonEmptyArray(SegmentAssessment)
}).annotate({ description: "The model's assessment of one trait against one file, segment by segment." })

export const validDisputes = (assessment: Assessment, threshold: Threshold) =>
  Array.every(assessment.segments, (segment) => isDisputeValid(threshold, segment))

/** Keep a dispute only while the same segment still qualifies as a violation. */
export const reinterpret = (assessment: Assessment, threshold: Threshold): Assessment => {
  const segments = Array.map(assessment.segments, (segment) => {
    if (isDisputeValid(threshold, segment)) return segment
    const { disputed: _, ...score } = segment
    return score
  })
  return { segments }
}
