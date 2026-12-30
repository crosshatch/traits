import type * as Array from "effect/Array"
import * as Record from "effect/Record"
import * as S from "effect/Schema"

import { Threshold, type WorkspacePath } from "../schema/index.ts"
import { Trait } from "../Trait/index.ts"
import type { Report } from "./Report.ts"
import { UncertainSegment } from "./UncertainSegment.ts"

/** The segments one trait scored uncertainly, with its subject, assertion and cutoffs. */
export type Uncertain = typeof Uncertain.Type
export const Uncertain = S.Struct({
  subject: Trait.fields.subject,
  assertion: Trait.fields.assertion,
  range: Threshold.Threshold,
  segments: S.NonEmptyArray(UncertainSegment)
})

/** Group uncertain scores by trait for presentation. */
export const fromReport = (report: Report): Readonly<Record<WorkspacePath, Uncertain>> | undefined => {
  const groups = new Map<
    WorkspacePath,
    { readonly range: Threshold.Threshold; readonly segments: Array.NonEmptyArray<UncertainSegment> }
  >()
  for (const { scores, path, trait, location, threshold, verdict } of report.findings) {
    if (verdict._tag !== "Uncertain") {
      continue
    }
    const entry = { scores, path, ...(location && { location }), reason: verdict.reason }
    const group = groups.get(trait)
    if (group !== undefined) {
      group.segments.push(entry)
    } else {
      groups.set(trait, { range: threshold, segments: [entry] })
    }
  }
  if (groups.size === 0) {
    return undefined
  }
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
