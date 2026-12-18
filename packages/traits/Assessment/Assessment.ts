import { Array, Option, pipe, Schema as S, Struct } from "effect"

import * as Location from "../schema/Location.ts"
import { equivalent, Threshold } from "../schema/Threshold.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { Dispute } from "./Dispute.ts"
import { SegmentAssessment, violates } from "./SegmentAssessment.ts"

/** The model's assessment of one trait against one file, segment by segment. */
export type Assessment = typeof Assessment.Type
export const Assessment = S.Struct({
  /** The cutoffs used for this assessment. */
  threshold: Threshold,
  segments: S.NonEmptyArray(SegmentAssessment)
})
  .annotate({ description: "The model's assessment of one trait against one file, segment by segment." })
  .check(
    S.makeFilter(
      ({ threshold, segments }) =>
        Array.every(segments, (s) => s.disputed === undefined || violates(threshold)(Struct.omit(s, ["disputed"]))),
      { message: "Only a violating segment can be disputed." }
    )
  )

/** Keep a dispute only while the same segment still qualifies as a violation. */
export const reinterpret = (assessment: Assessment, threshold: Threshold): Assessment => {
  if (equivalent(assessment.threshold, threshold)) return assessment
  const segments = Array.map(assessment.segments, (segment) => {
    if (segment.disputed === undefined) return segment
    const score = Struct.omit(segment, ["disputed"])
    return violates(threshold)(score) ? segment : score
  })
  return { threshold, segments }
}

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
