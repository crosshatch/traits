import { Effect } from "effect"

import * as JsonString from "../util/JsonString.ts"
import { Report } from "./Report.ts"

/** Incomplete checks explain coverage gaps and never request edits. */
export const toPrompt = (report: Report) =>
  JsonString.encode(Report)(report).pipe(
    Effect.map(
      (json) =>
        `Edit the workspace directly in non-interactive mode. Preserve unrelated changes, do not run Traits or commit, and summarize the edits and any unresolved findings. Fix only the violations listed for each file, using the guidance for the violated trait. Locations use one-based lines and UTF-16 columns, with an inclusive start and exclusive end. Each violation's adherence is the probability that the assertion holds, judged against its threshold; one close to the threshold may be a false positive, so check it before editing. Entries under incomplete are checks that could not finish. They are informational: do not infer violations or edit files on their basis.\n\n${json}`
    )
  )
