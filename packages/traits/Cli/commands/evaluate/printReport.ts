import { Array, Console, Effect, Record } from "effect"

import * as IncompleteAssessmentReason from "../../../Assessment/IncompleteAssessmentReason.ts"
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
  for (const { path, trait, location, verdict, applicability, adherence, threshold } of report.findings) {
    if (verdict._tag === "Inconclusive") continue
    if (!verbose && verdict._tag !== "Dismissed" && verdict._tag !== "Violation") continue
    const details: Array<string> = []
    if (verbose) {
      const scores = [`applicability ${applicability}`]
      if (adherence !== undefined) scores.push(`adherence ${adherence}`)
      scores.push(`threshold [${threshold[0]}, ${threshold[1]})`)
      details.push(Array.join(scores, ", "))
      if (verdict._tag === "Dismissed") details.push(`Reason: ${verdict.reason}`)
    }
    rows.push({ status: verdict._tag, row: { path, trait, location }, details })
  }
  for (const { path, trait, reason } of report.incomplete) {
    rows.push({ status: "Incomplete", row: { path, trait }, details: [IncompleteAssessmentReason.render(reason)] })
  }
  for (const [trait, group] of Record.toEntries(Report.inconclusive(report) ?? {})) {
    for (const segment of group.segments) {
      const { path, location } = segment
      if (!verbose) {
        rows.push({ status: "Inconclusive", row: { path, trait, location } })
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
      rows.push({ status: "Inconclusive", row: { path, trait, location }, details })
    }
  }
  if (rows.length === 0) return
  yield* Console.log(`${FindingsTable.render(rows, display, FindingStatus.render)}\n`)
  const definitions = FindingStatus.renderDefinitions(
    Array.map(rows, ({ status }) => status),
    display
  )
  if (definitions !== "") yield* Console.log(`${definitions}\n`)
})
