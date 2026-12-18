import { Effect } from "effect"

import * as JsonString from "../util/JsonString.ts"
import { Report } from "./Report.ts"

/** Incomplete checks explain coverage gaps and never request edits. */
export const toPrompt = (report: Report) =>
  JsonString.encode(Report)(report).pipe(
    Effect.map(
      (json) =>
        `Edit the workspace directly in non-interactive mode. Preserve unrelated changes, do not run Traits or commit, and summarize the edits and any unresolved findings. Fix only the violations listed for each file, using the guidance for the violated trait. Locations use one-based lines and UTF-16 columns, with an inclusive start and exclusive end. Each violation's adherence is the probability that the assertion holds, judged against its threshold; verify each finding against the source before editing. For a false positive, leave the source unchanged and suggest a precise clarification to the trait assertion that preserves real violations. Do not change traits, configuration or saved assessments to clear a finding. Entries under incomplete are checks that could not finish. They are informational: do not infer violations or edit files on their basis.\n\n${json}`
    )
  )
