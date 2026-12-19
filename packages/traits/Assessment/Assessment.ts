import { Array, Option, pipe, Schema as S } from "effect"

import * as PositionRange from "../schema/PositionRange.ts"
import type { Threshold } from "../schema/Threshold.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { TraitName } from "../Trait/index.ts"
import type { Dispute } from "./Dispute.ts"
import { SegmentAssessment, verdict, violates } from "./SegmentAssessment.ts"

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

export const applyDisputes = (
  assessment: Assessment,
  threshold: Threshold,
  disputes: ReadonlyArray<Dispute>,
  path: WorkspacePath,
  name: TraitName
) => {
  const accepted: Array<Dispute> = []
  const matches = Array.filter(disputes, (item) => item.path === path && item.trait === name)
  if (matches.length === 0) return { assessment, accepted }
  const segments = Array.map(assessment.segments, (segment) => {
    if (!pipe(segment, violates(threshold))) return segment
    const dispute = Array.findFirst(matches, (item) => PositionRange.equivalence(item.location, segment.location)).pipe(
      Option.getOrUndefined
    )
    if (dispute === undefined) return segment
    accepted.push(dispute)
    return { ...segment, disputed: dispute.reason }
  })
  return { assessment: accepted.length > 0 ? { ...assessment, segments } : assessment, accepted }
}
