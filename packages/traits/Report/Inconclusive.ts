import { type Array, Record, Schema as S } from "effect"

import { SegmentScores } from "../Assessment/SegmentAssessment.ts"
import { PositionRange } from "../schema/PositionRange.ts"
import { Threshold } from "../schema/Threshold.ts"
import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { Trait } from "../Trait/index.ts"
import type { Report } from "./Report.ts"

export type InconclusiveSegment = typeof InconclusiveSegment.Type
export const InconclusiveSegment = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  location: PositionRange.pipe(S.optionalKey),
  reason: S.Literals(["applicability", "adherence"])
})
  .annotate({ description: "A segment whose subject or assertion score falls between the cutoffs." })
  .check(
    S.makeFilter((segment) => segment.scores[segment.reason] !== undefined, {
      message: "An inconclusive segment must include the score for its reason."
    })
  )

export type Inconclusive = typeof Inconclusive.Type
export const Inconclusive = S.Struct({
  subject: Trait.fields.subject,
  assertion: Trait.fields.assertion,
  range: Threshold,
  segments: S.NonEmptyArray(InconclusiveSegment)
})

/** Group uncertain scores by trait for refinement and presentation. */
export const inconclusive = (report: Report): Readonly<Record<WorkspacePath, Inconclusive>> | undefined => {
  const groups = new Map<
    WorkspacePath,
    { readonly range: Threshold; readonly segments: Array.NonEmptyArray<InconclusiveSegment> }
  >()
  for (const finding of report.findings) {
    if (finding.verdict._tag !== "Inconclusive") continue
    const { trait, threshold, verdict, ...segment } = finding
    const entry = { ...segment, reason: verdict.reason }
    const group = groups.get(trait)
    if (group !== undefined) group.segments.push(entry)
    else groups.set(trait, { range: threshold, segments: [entry] })
  }
  if (groups.size === 0) return undefined
  return Record.fromIterableWith(groups, ([trait, group]) => {
    const { subject, assertion } = report.guidance[trait] ?? {}
    return [
      trait,
      {
        ...group,
        ...(subject !== undefined && { subject }),
        ...(assertion !== undefined && { assertion })
      }
    ]
  })
}
