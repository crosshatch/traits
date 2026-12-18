import { Array, Console, Effect, pipe, Record, Schema as S } from "effect"

import type { Dispute } from "../../../Assessment/Dispute.ts"
import * as IncompleteAssessmentReason from "../../../Assessment/IncompleteAssessmentReason.ts"
import * as Report from "../../../Report/index.ts"
import { type Location, LocationFromString } from "../../../schema/Location.ts"
import { formatCount } from "../../../util/formatCount.ts"
import * as Display from "../../Display.ts"
import * as FindingsTable from "../../FindingsTable.ts"

const at = Effect.fnUntraced(function* (path: string, location: Location | undefined) {
  return location === undefined ? path : `${path}:${yield* pipe(location, S.encodeEffect(LocationFromString))}`
})

export const printReport = Effect.fnUntraced(function* (
  report: Report.Report | undefined,
  verbose: boolean,
  accepted?: ReadonlyArray<Dispute> | undefined,
  summarize: boolean = accepted === undefined
) {
  const display = yield* Display.stdout
  const rows: Array<FindingsTable.Row> = []
  for (const { path, trait, location } of accepted ?? []) {
    const where = yield* at(path, location)
    rows.push({ status: "disputed", trait, location: where })
  }
  for (const { path, violations, incomplete } of report?.files ?? []) {
    for (const { trait, location } of violations ?? []) {
      const where = yield* at(path, location)
      rows.push({ status: "violation", trait, location: where })
    }
    for (const { trait, reason } of incomplete ?? []) {
      rows.push({ status: "incomplete", trait, location: path, details: [IncompleteAssessmentReason.render(reason)] })
    }
  }
  let segments = 0
  for (const [trait, group] of Record.toEntries(report?.inconclusive ?? {})) {
    segments += group.segments.length
    for (const segment of group.segments) {
      const where = yield* at(segment.path, segment.location)
      if (!verbose) {
        rows.push({ status: "inconclusive", trait, location: where })
        continue
      }
      const details: Array<string> = []
      if (segment === group.segments[0]) {
        details.push(`${formatCount(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`)
        if (group.subject !== undefined) details.push(`Subject: ${group.subject}`)
        if (group.assertion !== undefined) details.push(`Assertion: ${group.assertion}`)
      }
      const scores = [`applicability ${segment.applicability}`]
      if (segment.adherence !== undefined) scores.push(`adherence ${segment.adherence}`)
      details.push(
        `review ${segment.reason === "applicability" ? "subject" : "assertion"}  ${Array.join(scores, ", ")}`
      )
      rows.push({ status: "inconclusive", trait, location: where, details })
    }
  }
  if (rows.length > 0) yield* Console.log(`${FindingsTable.render(rows, display)}\n`)
  const summaryLines: Array<string> = []
  if (summarize && report !== undefined && Report.hasViolations(report)) {
    const { violations, files } = Report.counts(report)
    summaryLines.push(`${formatCount(violations, "violation")} across ${formatCount(files, "file")}`)
  }
  if (!verbose && segments > 0) {
    summaryLines.push(`${formatCount(segments, "inconclusive finding")}.`)
  }
  if (summaryLines.length > 0) yield* Display.log(Array.join(summaryLines, "\n"), summarize)
  return FindingsTable.renderDefinitions(rows, display)
})
