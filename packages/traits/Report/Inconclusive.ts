import { Array, Record, Schema as S } from "effect"

import { SegmentScores, verdict } from "../Assessment/index.ts"
import type { CheckResult } from "../CheckResult/CheckResult.ts"
import * as TraitResult from "../CheckResult/TraitResult.ts"
import { PositionRange, Threshold, WorkspacePath } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"
import type { Report } from "./Report.ts"
import { Verdict } from "./Verdict.ts"

export type InconclusiveSegment = typeof InconclusiveSegment.Type
export const InconclusiveSegment = S.Struct({
  scores: SegmentScores,
  path: WorkspacePath,
  location: PositionRange.PositionRange.pipe(S.optionalKey),
  reason: Verdict.cases.Inconclusive.fields.reason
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
  range: Threshold.Threshold,
  segments: S.NonEmptyArray(InconclusiveSegment)
})

/** Group uncertain scores by trait for refinement and presentation. */
export const inconclusive = (report: Report): Readonly<Record<WorkspacePath, Inconclusive>> | undefined => {
  const groups = new Map<
    WorkspacePath,
    { readonly range: Threshold.Threshold; readonly segments: Array.NonEmptyArray<InconclusiveSegment> }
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

/** Count how a later check settled the segments that were inconclusive before. */
export const settled = (groups: Readonly<Record<WorkspacePath, Inconclusive>>, checkResult: CheckResult) => {
  let resolved = 0
  let violations = 0
  let unverified = 0
  for (const [traitPath, group] of Record.toEntries(groups)) {
    for (const { path, location } of group.segments) {
      const assessment = TraitResult.assessment(checkResult.files[path]?.traits[traitPath])
      const segment = Array.findFirst(assessment?.segments ?? [], (item) =>
        PositionRange.equivalence(location, item.location)
      )
      if (segment._tag === "None") {
        unverified++
        continue
      }
      const outcome = verdict(checkResult.threshold, segment.value)
      if (outcome._tag === "Inconclusive") continue
      resolved++
      if (outcome._tag === "Violation") violations++
    }
  }
  return { resolved, violations, unverified }
}
