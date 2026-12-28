import { Effect, pipe } from "effect"

import { type Report, ReviewInput } from "../Report/index.ts"
import * as JsonString from "../util/JsonString.ts"

export const toPrompt = (report: Report, mode: "review" | "fix") => {
  const instructions =
    mode === "review"
      ? "Review in read-only mode. Do not create, edit or delete files."
      : "Edit the workspace directly in non-interactive mode. Fix only genuine violations. Preserve unrelated changes. Do not change traits, configuration or saved assessments. Leave findings in edited files for the next review."
  return pipe(
    ReviewInput.fromReport(report),
    JsonString.encode(ReviewInput.ReviewInput),
    Effect.map(
      (json) =>
        `${instructions} Verify ${mode === "review" ? "each dismissible finding" : "each finding"} against the source and trait guidance. Do not run Traits or commit. Locations use one-based lines and UTF-16 columns with an exclusive end. A finding says that something within its location may violate the trait, or something in the file when it has no location. Conformance is the probability that the assertion holds, given that the subject applies. Suspicions fall below the lower cutoff of the threshold pair. Ignore incomplete checks. Summarize your conclusions in plain text. Only dismiss findings where metadata.dismissible is true. A dismissal passes the finding's whole location, or the whole file when it has none, so dismiss only after confirming that nothing there violates the trait. For each such false positive, start a separate line with the finding ID and verdict (e.g. #3 False positive.) followed by concrete evidence, at most 2000 characters. Use only one finding ID per line. Distinguish fixes and uncertain findings from dismissals.\n\n${json}`
    )
  )
}
