import { type Array, Record, Schema as S } from "effect"

import { SegmentScores, verdict } from "../Assessment/index.ts"
import * as Check from "../Check/index.ts"
import { PositionRange, Threshold, WorkspacePath } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"
import type { Report } from "./Report.ts"
import { Verdict } from "./Verdict.ts"

export type UncertainSegment = typeof UncertainSegment.Type
export const UncertainSegment = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  reason: Verdict.cases.Uncertain.fields.reason
})
  .annotate({ description: "A segment whose subject or assertion score falls between the cutoffs." })
  .check(
    S.makeFilter((segment) => segment.scores[segment.reason] !== undefined, {
      message: "An uncertain segment must include the score for its reason."
    })
  )

export type Uncertain = typeof Uncertain.Type
export const Uncertain = S.Struct({
  subject: Trait.fields.subject,
  assertion: Trait.fields.assertion,
  range: Threshold.Threshold,
  segments: S.NonEmptyArray(UncertainSegment)
})

/** Group uncertain scores by trait for refinement and presentation. */
export const uncertain = (report: Report): Readonly<Record<WorkspacePath, Uncertain>> | undefined => {
  const groups = new Map<
    WorkspacePath,
    { readonly range: Threshold.Threshold; readonly segments: Array.NonEmptyArray<UncertainSegment> }
  >()
  for (const finding of report.findings) {
    if (finding.verdict._tag !== "Uncertain") continue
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

/** Count how a later check settled the segments that were uncertain before. */
export const settled = (groups: Readonly<Record<WorkspacePath, Uncertain>>, checkResult: Check.CheckResult) => {
  let resolved = 0
  let deviations = 0
  let unverified = 0
  for (const [traitPath, group] of Record.toEntries(groups)) {
    for (const [path, segments] of Map.groupBy(group.segments, (segment) => segment.path)) {
      const assessment = Check.assessment(checkResult.files[path]?.traits[traitPath])
      const byLocation = PositionRange.index(assessment?.segments ?? [])
      for (const { location } of segments) {
        const segment = byLocation.get(PositionRange.key(location))
        if (segment === undefined) {
          unverified++
          continue
        }
        const outcome = verdict(checkResult.threshold, segment)
        if (outcome._tag === "Uncertain") continue
        resolved++
        if (outcome._tag === "Deviation") deviations++
      }
    }
  }
  return { resolved, deviations, unverified }
}
