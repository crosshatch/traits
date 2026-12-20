import { Array, Console, Effect, Record } from "effect"

import type { Dispute } from "../../../Assessment/Dispute.ts"
import * as IncompleteAssessmentReason from "../../../Assessment/IncompleteAssessmentReason.ts"
import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as FindingsTable from "../../FindingsTable.ts"

export const printReport = Effect.fnUntraced(function* (
  report: Report.Report | undefined,
  verbose: boolean,
  accepted?: ReadonlyArray<Dispute> | undefined,
  summarize: boolean = accepted === undefined
) {
  const display = yield* Display.stdout
  const rows: Array<FindingsTable.Row> = []
  for (const { path, trait, location } of accepted ?? []) {
    rows.push({ status: "disputed", row: { path, trait, location } })
  }
  for (const { path, violations, incomplete } of report?.files ?? []) {
    for (const { trait, location } of violations ?? []) {
      rows.push({ status: "violation", row: { path, trait, location } })
    }
    for (const { trait, reason } of incomplete ?? []) {
      rows.push({ status: "incomplete", row: { path, trait }, details: [IncompleteAssessmentReason.render(reason)] })
    }
  }
  let segments = 0
  for (const [trait, group] of Record.toEntries(report?.inconclusive ?? {})) {
    segments += group.segments.length
    for (const segment of group.segments) {
      const { path, location } = segment
      if (!verbose) {
        rows.push({ status: "inconclusive", row: { path, trait, location } })
        continue
      }
      const details: Array<string> = []
      if (segment === group.segments[0]) {
        details.push(`${Format.pluralize(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`)
        if (group.subject !== undefined) details.push(`Subject: ${group.subject}`)
        if (group.assertion !== undefined) details.push(`Assertion: ${group.assertion}`)
      }
      const scores = [`applicability ${segment.applicability}`]
      if (segment.adherence !== undefined) scores.push(`adherence ${segment.adherence}`)
      details.push(
        `review ${segment.reason === "applicability" ? "subject" : "assertion"}  ${Array.join(scores, ", ")}`
      )
      rows.push({ status: "inconclusive", row: { path, trait, location }, details })
    }
  }
  if (rows.length > 0) yield* Console.log(`${FindingsTable.render(rows, display)}\n`)
  const summaryLines: Array<string> = []
  if (summarize && report !== undefined && Report.hasViolations(report)) {
    const { violations, files } = Report.counts(report)
    summaryLines.push(`${Format.pluralize(violations, "violation")} across ${Format.pluralize(files, "file")}`)
  }
  if (!verbose && segments > 0) {
    summaryLines.push(`${Format.pluralize(segments, "inconclusive finding")}.`)
  }
  if (summaryLines.length > 0) yield* Display.log(Array.join(summaryLines, "\n"), summarize)
  return FindingsTable.renderDefinitions(rows, display)
})
