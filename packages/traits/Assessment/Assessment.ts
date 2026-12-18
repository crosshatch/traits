import { Array, Option, pipe, Schema as S } from "effect"

import * as Location from "../schema/Location.ts"
import { Threshold } from "../schema/Threshold.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { Dispute } from "./Dispute.ts"
import { applies, SegmentAssessment, violates } from "./SegmentAssessment.ts"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  /** The cutoff the probabilities were judged against. */
  threshold: Threshold,
  segments: S.NonEmptyArray(SegmentAssessment)
})
  .annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
  .check(
    S.makeFilter(
      ({ threshold, segments }) =>
        Array.every(segments, (segment) => pipe(segment, applies(threshold)) === (segment.adherence !== undefined)),
      { message: "An adherence probability is required exactly when the trait applies." }
    ),
    S.makeFilter(
      ({ threshold, segments }) =>
        Array.every(
          segments,
          ({ disputed, adherence }) => disputed === undefined || (adherence !== undefined && adherence < threshold)
        ),
      { message: "Only a violating segment can be disputed." }
    )
  )

export const applyDisputes = (
  assessment: Assessment,
  disputes: ReadonlyArray<Dispute>,
  path: WorkspacePath,
  name: TraitName
) => {
  const accepted: Array<Dispute> = []
  const matches = Array.filter(disputes, (item) => item.path === path && item.trait === name)
  if (matches.length === 0) return { assessment, accepted }
  const segments = Array.map(assessment.segments, (segment) => {
    if (!pipe(segment, violates(assessment.threshold))) return segment
    const dispute = Array.findFirst(matches, (item) => Location.equivalence(item.location, segment.location)).pipe(
      Option.getOrUndefined
    )
    if (dispute === undefined) return segment
    accepted.push(dispute)
    return { ...segment, disputed: dispute.reason }
  })
  return { assessment: accepted.length > 0 ? { ...assessment, segments } : assessment, accepted }
}
