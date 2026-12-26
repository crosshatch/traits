import { Array, Context, Effect, Layer, Struct } from "effect"

import type { PinnedAssessment } from "../Assessment/index.ts"
import type * as Check from "../Check/index.ts"
import * as Report from "../Report/index.ts"
import type { Reason } from "../schema/index.ts"
import * as Snapshot from "./Snapshot.ts"

export class Findings extends Context.Service<
  Findings,
  {
    /** Builds the report for a check result and makes it the snapshot, replacing the finding IDs of the previous one. */
    readonly publish: (checkResult: Check.CheckResult) => Effect.Effect<Report.Report | undefined>
    /** The latest published check result and its report, with the dismissals made since. Undefined before the first one. */
    readonly snapshot: () => Snapshot.Snapshot | undefined
    /** Looks up a deviation of the latest report by ID. Undefined when the ID is unknown, expired or already dismissed. */
    readonly resolve: (id: Report.FindingId) => PinnedAssessment<Report.Deviation> | "NotDismissible" | undefined
    /** Marks these deviations as dismissed in the snapshot and retires their IDs. */
    readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Reason>) => void
  }
>()("traits/Review/Findings") {}

export const layer = Layer.effect(
  Findings,
  Effect.gen(function* () {
    const nextId = yield* Report.FindingIdGenerator.FindingIdGenerator
    let current = new Map<Report.FindingId, PinnedAssessment<Report.Deviation> | "NotDismissible">()
    let snapshot: Snapshot.Snapshot | undefined
    const publish = Effect.fnUntraced(
      function* (checkResult: Check.CheckResult) {
        const report = yield* Report.make(checkResult)
        snapshot = Snapshot.fromCheckResult(checkResult, report)
        current = Report.indexFindings({ report, checkResult, ineligible: "NotDismissible" })
        return report
      },
      Effect.provideService(Report.FindingIdGenerator.FindingIdGenerator, nextId)
    )
    return {
      publish,
      snapshot: () => snapshot,
      resolve: (id) => current.get(id),
      dismiss: (reasons) => {
        if (snapshot === undefined || reasons.size === 0) return
        for (const id of reasons.keys()) current.delete(id)
        const findings = Array.map(snapshot.report.findings, (finding) => {
          if (finding._tag !== "Deviation") return finding
          const reason = reasons.get(finding.id)
          if (reason === undefined) return finding
          const segment = Struct.omit(finding, ["_tag", "id", "dismissible"])
          return Report.Finding.Finding.cases.Dismissed.make({ ...segment, reason })
        })
        snapshot = { ...snapshot, report: { ...snapshot.report, findings } }
      }
    }
  })
).pipe(Layer.provide(Report.FindingIdGenerator.layer))
