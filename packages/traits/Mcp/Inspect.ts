import * as Tool from "effect/ai/Tool"
import * as Toolkit from "effect/ai/Toolkit"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { Findings, Snapshot } from "../Review/index.ts"

export const InspectResult = S.Struct({
  snapshot: Snapshot.Snapshot.pipe(S.optionalKey)
})

export const Inspect = Tool.make("inspect", {
  description:
    "Read the last successful check in this session, including passes, suspicions, accepted dismissals, incomplete checks, filter exclusions and baseline passes. No file reads or model calls. Returns {} before the first successful check. This snapshot may predate workspace edits. Filter by workspace-relative input path, trait file path or overlapping location (one-based, end exclusive). Whole-file results include every location. Files excluded by all path filters have no digest. Match report.findings to files by path and to checkContext.traits by file.path. scores.probabilities contains the original model probabilities. No textual model rationale is recorded.",
  parameters: Snapshot.SnapshotFilter,
  success: InspectResult
})
  .annotate(Tool.Title, "Inspect Assessments")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Inspect)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const session = yield* Findings.Findings
    return {
      inspect: Effect.fn("Mcp.inspect")(function* (filter) {
        const snapshot = session.snapshot()
        return snapshot === undefined ? {} : { snapshot: Snapshot.filter(snapshot, filter) }
      })
    }
  })
)
