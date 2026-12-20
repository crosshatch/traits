import { Schema as S } from "effect"

import type { Threshold } from "../schema/Threshold.ts"
import { SegmentAssessment, verdict } from "./SegmentAssessment.ts"

export const isDismissalValid = (threshold: Threshold, segment: SegmentAssessment) =>
  segment.dismissed === undefined || verdict(threshold, segment) === "dismissed"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  segments: S.NonEmptyArray(SegmentAssessment)
}).annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
