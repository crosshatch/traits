import { Array, Effect } from "effect"

import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"

export const printSummary = Effect.fnUntraced(function* (
  report: Report.Report | undefined,
  include: "all" | "violations" | "inconclusive"
) {
  if (report === undefined) return
  const lines: Array<string> = []
  if (include !== "inconclusive") {
    const { violations, files } = Report.counts(report)
    if (violations > 0)
      lines.push(`${Format.pluralize(violations, "violation")} across ${Format.pluralize(files, "file")}`)
  }
  if (include !== "violations") {
    const segments = Array.countBy(report.findings, ({ verdict }) => verdict._tag === "Inconclusive")
    if (segments > 0) lines.push(`${Format.pluralize(segments, "inconclusive finding")}.`)
  }
  if (lines.length > 0) yield* Display.log(Array.join(lines, "\n"), include !== "inconclusive")
})
