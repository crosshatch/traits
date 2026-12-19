import { Schema as S } from "effect"

import { validScores } from "../Assessment/SegmentAssessment.ts"
import { PositionRange } from "../schema/PositionRange.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"

export type InconclusiveSegment = typeof InconclusiveSegment.Type
export const InconclusiveSegment = S.Struct({
  path: WorkspacePath,
  location: PositionRange.pipe(S.optionalKey),
  reason: S.Literals(["applicability", "adherence"]),
  applicability: Probability,
  adherence: Probability.pipe(S.optionalKey)
})
  .annotate({ description: "A segment whose subject or assertion score falls between the cutoffs." })
  .check(
    S.makeFilter(
      (segment) => validScores(segment.applicability, segment.adherence) && segment[segment.reason] !== undefined,
      {
        message: "An inconclusive segment must include the score for its reason."
      }
    )
  )

export type Inconclusive = typeof Inconclusive.Type
export const Inconclusive = S.Struct({
  subject: S.String.pipe(S.optionalKey),
  assertion: S.String.pipe(S.optionalKey),
  range: Threshold,
  segments: S.NonEmptyArray(InconclusiveSegment)
})
