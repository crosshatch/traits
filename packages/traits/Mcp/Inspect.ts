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
    "Reads the last successful check in this session without rerunning it: passes, suspicions, accepted dismissals, incomplete checks, filter exclusions and baseline passes. Returns {} before the first successful check. The snapshot may predate workspace edits. path, trait and location narrow what is returned. Match report.findings to files by path and to checkContext.traits by pin.path.",
  parameters: Snapshot.SnapshotFilter,
  success: InspectResult
})
  .annotate(Tool.Title, "Inspect Assessments")
  .annotate(Tool.Strict, true)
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
