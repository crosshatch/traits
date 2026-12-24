import { Array, Effect } from "effect"

import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"

export const printSummary = Effect.fnUntraced(function* (
  report: Report.Report | undefined,
  include: "all" | "violations" | "uncertain"
) {
  if (report === undefined) return
  const lines: Array<string> = []
  if (include !== "uncertain") {
    const { violations, files } = Report.counts(report)
    if (violations > 0)
      lines.push(`${Format.pluralize(violations, "violation")} across ${Format.pluralize(files, "file")}`)
  }
  if (include !== "violations") {
    const segments = Array.countBy(report.findings, ({ verdict }) => verdict._tag === "Uncertain")
    if (segments > 0) lines.push(`${Format.pluralize(segments, "uncertain finding")}.`)
  }
  if (lines.length > 0) yield* Display.log(Array.join(lines, "\n"), include !== "uncertain")
})
