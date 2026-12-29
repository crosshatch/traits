import { Schema as S } from "effect"

import { SegmentScores, UncertaintyReason } from "../Assessment/index.ts"
import { PositionRange, WorkspacePath } from "../schema/index.ts"

/** A segment whose subject or assertion score falls between the cutoffs. */
export type UncertainSegment = typeof UncertainSegment.Type
export const UncertainSegment = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  reason: UncertaintyReason
})
  .annotate({ description: "A segment whose subject or assertion score falls between the cutoffs." })
  .check(
    S.makeFilter((segment) => segment.scores[segment.reason] !== undefined, {
      identifier: "UncertainScorePresent",
      title: "Uncertain score present",
      description: "An uncertain segment includes the score its reason refers to.",
      message: "An uncertain segment must include the score for its reason."
    })
  )
