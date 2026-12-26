import { Array, Console, Effect, Record } from "effect"

import { IncompleteAssessmentReason } from "../../../Assessment/index.ts"
import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"
import * as FindingsTable from "../../FindingsTable.ts"
import { Verbose } from "../../Flags.ts"
import * as FindingStatus from "./FindingStatus.ts"

export const printReport = Effect.fnUntraced(function* (report: Report.Report | undefined) {
  if (report === undefined) return
  const verbose = yield* Verbose
  const display = yield* Display.stdout
  const rows: Array<FindingsTable.Row<FindingStatus.FindingStatus>> = []
  for (const finding of report.findings) {
    const { path, trait, location, scores, threshold } = finding
    if (finding._tag === "Uncertain") continue
    if (!verbose && finding._tag !== "Dismissed" && finding._tag !== "Deviation") continue
    const details: Array<string> = []
    if (verbose) {
      details.push(`${Report.renderScores(scores)}, threshold [${threshold[0]}, ${threshold[1]})`)
      if (finding._tag === "Dismissed") details.push(`Reason: ${finding.reason}`)
    }
    rows.push({ status: finding._tag, row: { path, trait, location }, details })
  }
  for (const { path, check } of report.incomplete) {
    rows.push({
      status: "Incomplete",
      row: { path, trait: check.trait },
      details: [IncompleteAssessmentReason.render(check.reason)]
    })
  }
  for (const [trait, group] of Record.toEntries(Report.uncertain(report) ?? {})) {
    for (const segment of group.segments) {
      const { path, location } = segment
      if (!verbose) {
        rows.push({ status: "Uncertain", row: { path, trait, location } })
        continue
      }
      const details: Array<string> = []
      if (segment === group.segments[0]) {
        details.push(`${Format.pluralize(group.segments.length, "segment")} in [${group.range[0]}, ${group.range[1]})`)
        if (group.subject !== undefined) details.push(`Subject: ${group.subject}`)
        if (group.assertion !== undefined) details.push(`Assertion: ${group.assertion}`)
      }
      details.push(
        `review ${segment.reason === "applicability" ? "subject" : "assertion"}  ${Report.renderScores(segment.scores)}`
      )
      rows.push({ status: "Uncertain", row: { path, trait, location }, details })
    }
  }
  if (rows.length === 0) return
  yield* Console.log(`${FindingsTable.render({ rows, display, renderStatus: FindingStatus.render })}\n`)
  const definitions = FindingStatus.renderDefinitions(
    Array.map(rows, ({ status }) => status),
    display
  )
  if (definitions !== "") yield* Console.log(`${definitions}\n`)
})
