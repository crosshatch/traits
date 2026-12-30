import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"

import { type Report, ReviewInput } from "../Report/index.ts"
import * as JsonString from "../util/JsonString.ts"

export const toPrompt = (report: Report) =>
  pipe(
    ReviewInput.fromReport(report),
    JsonString.encode(ReviewInput.ReviewInput),
    Effect.map(
      (json) =>
        `Review in read-only mode. Do not create, edit or delete files. Verify each dismissible finding against the source and trait guidance. Do not run Traits or commit. Locations use one-based lines and UTF-16 columns with an exclusive end. A finding says that something within its location may violate the trait, or something in the file when it has no location. Conformance is the probability that the assertion holds, given that the subject applies. Suspicions fall below the lower cutoff of the threshold pair. Ignore incomplete checks. Summarize your conclusions in plain text. Only dismiss findings where metadata.dismissible is true. A dismissal passes the finding's whole location, or the whole file when it has none, so dismiss only after confirming that nothing there violates the trait. For each such false positive, start a separate line with the finding ID and verdict (e.g. #3 False positive.) followed by concrete evidence, at most 2000 characters. Use only one finding ID per line. Distinguish uncertain findings from dismissals.\n\n${json}`
    )
  )
