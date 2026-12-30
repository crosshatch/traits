import * as Array from "effect/Array"
import * as Effect from "effect/Effect"

import * as Report from "../../../Report/index.ts"
import * as Format from "../../../util/Format.ts"
import * as Display from "../../Display.ts"

export const printSummary = Effect.fnUntraced(function* (
  report: Report.Report,
  include: "all" | "suspicions" | "uncertain"
) {
  const lines: Array<string> = []
  if (include !== "uncertain" && report.contradictions !== undefined) {
    lines.push(
      `${Format.pluralize(report.contradictions.length, "contradiction")} between traits; those traits were not checked.`
    )
  }
  if (include !== "uncertain") {
    const { suspicions, files } = Report.counts(report)
    if (suspicions > 0) {
      lines.push(`${Format.pluralize(suspicions, "suspicion")} across ${Format.pluralize(files, "file")}`)
    }
  }
  if (include !== "suspicions") {
    const uncertain = Array.countBy(report.findings, (finding) => finding.verdict._tag === "Uncertain")
    if (uncertain > 0) {
      lines.push(`${Format.pluralize(uncertain, "uncertain finding")}.`)
    }
  }
  if (Array.isReadonlyArrayNonEmpty(lines)) {
    yield* Display.log(Array.join(lines, "\n"), include !== "uncertain")
  }
})
