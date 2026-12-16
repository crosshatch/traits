import { Array, Schema as S } from "effect"

import { Threshold } from "../schema/Threshold.ts"
import { applies, SegmentAssessment } from "./SegmentAssessment.ts"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  /** The cutoff the probabilities were judged against. */
  threshold: Threshold,
  segments: S.NonEmptyArray(SegmentAssessment)
}).check(
  S.makeFilter(
    ({ threshold, segments }) =>
      Array.every(segments, (segment) => applies(threshold)(segment) === (segment.adherence !== undefined)),
    { message: "An adherence probability is required exactly when the trait applies." }
  )
)
