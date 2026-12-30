import * as Array from "effect/Array"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as Record from "effect/Record"

import { IncompleteAssessmentReason, renderScores } from "../../../Assessment/index.ts"
import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as FindingsTable from "../../FindingsTable.ts"
import { Verbose } from "../../Flags.ts"
import * as FindingStatus from "./FindingStatus.ts"

export const printReport = Effect.fnUntraced(function* (report: Report.Report) {
  const verbose = yield* Verbose
  const display = yield* Display.stdout
  for (const { first, second, probability } of report.contradictions ?? []) {
    yield* Console.log(`Contradicting traits, not checked (${probability.toFixed(2)})\n  ${first}\n  ${second}\n`)
  }
  const rows: Array<FindingsTable.Row<FindingStatus.FindingStatus>> = []
  for (const { path, trait, location, scores, threshold, verdict } of report.findings) {
    if (verdict._tag === "Uncertain") {
      continue
    }
    if (!verbose && verdict._tag !== "Dismissed" && verdict._tag !== "Suspicion") {
      continue
    }
    const details: Array<string> = []
    if (verbose) {
      details.push(`${renderScores(scores)}, threshold [${threshold[0]}, ${threshold[1]})`)
      if (verdict._tag === "Dismissed") {
        details.push(`Reason: ${verdict.reason}`)
      }
    }
    rows.push({ status: verdict._tag, row: { path, trait, location }, details })
  }
  for (const { path, check } of report.incomplete) {
    rows.push({
      status: "Incomplete",
      row: { path, trait: check.trait },
      details: [IncompleteAssessmentReason.render(check.reason)]
    })
  }
  for (const [trait, group] of Record.toEntries(Report.Uncertain.fromReport(report) ?? {})) {
    for (const segment of group.segments) {
      const { path, location } = segment
      if (!verbose) {
        rows.push({ status: "Uncertain", row: { path, trait, location } })
        continue
      }
      const details: Array<string> = []
      if (segment === group.segments[0]) {
        details.push(`${Format.pluralize(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`)
        if (group.subject !== undefined) {
          details.push(`Subject: ${group.subject}`)
        }
        if (group.assertion !== undefined) {
          details.push(`Assertion: ${group.assertion}`)
        }
      }
      details.push(
        `review ${segment.reason === "applicability" ? "subject" : "assertion"}  ${renderScores(segment.scores)}`
      )
      rows.push({ status: "Uncertain", row: { path, trait, location }, details })
    }
  }
  if (Array.isReadonlyArrayEmpty(rows)) {
    return
  }
  yield* Console.log(`${FindingsTable.render({ rows, display, renderStatus: FindingStatus.render })}\n`)
  const definitions = FindingStatus.renderDefinitions(
    Array.map(rows, (row) => row.status),
    display
  )
  if (definitions !== "") {
    yield* Console.log(`${definitions}\n`)
  }
})
