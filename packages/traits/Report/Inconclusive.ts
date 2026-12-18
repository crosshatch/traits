import { Schema as S } from "effect"

import { validScores } from "../Assessment/SegmentAssessment.ts"
import { Location } from "../schema/Location.ts"
import { Probability } from "../schema/Probability.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"

export type InconclusiveSegment = typeof InconclusiveSegment.Type
export const InconclusiveSegment = S.Struct({
  path: WorkspacePath,
  location: S.optionalKey(Location),
  reason: S.Literals(["applicability", "adherence"]),
  applicability: Probability,
  adherence: S.optionalKey(Probability)
}).check(
  S.makeFilter(
    (segment) => validScores(segment.applicability, segment.adherence) && segment[segment.reason] !== undefined,
    {
      message: "An inconclusive segment must include the score for its reason."
    }
  )
)

export type Inconclusive = typeof Inconclusive.Type
export const Inconclusive = S.Struct({
  subject: S.optionalKey(S.String),
  assertion: S.optionalKey(S.String),
  range: Threshold,
  segments: S.NonEmptyArray(InconclusiveSegment)
})
