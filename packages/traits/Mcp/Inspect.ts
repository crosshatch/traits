import { Effect, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"

import { Findings } from "../Review/Findings.ts"
import * as Snapshot from "../Review/Snapshot.ts"

export const InspectResult = S.Struct({
  snapshot: Snapshot.Snapshot.pipe(S.optionalKey)
})

export const Inspect = Tool.make("inspect", {
  description:
    "Read the last successful evaluate in this session, including passes, violations, accepted dismissals, incomplete checks and filter exclusions. No file reads, model calls or allowance use. Returns {} before the first successful evaluation. This snapshot may predate workspace edits. Filter by workspace-relative input path, trait file path or overlapping location (one-based, end exclusive). Whole-file results include every location. Files excluded by all path filters have no digest. Match report.findings to files by path and to evaluationContext.traits by file.path. scores.probabilities contains the original model probabilities. No textual model rationale is recorded.",
  parameters: Snapshot.SnapshotFilter,
  success: InspectResult
})
  .annotate(Tool.Title, "Inspect Assessments")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Inspect)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const session = yield* Findings
    return {
      inspect: Effect.fn("Mcp.inspect")(function* (filter) {
        const snapshot = session.snapshot()
        return snapshot === undefined ? {} : { snapshot: Snapshot.filter(snapshot, filter) }
      })
    }
  })
)
