import { Array, Context, Effect, Layer } from "effect"

import type { Dismissal, PinnedAssessment } from "../Assessment/index.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as Report from "../Report/index.ts"
import * as Snapshot from "./Snapshot.ts"

export class Findings extends Context.Service<
  Findings,
  {
    /** Builds the report for an evaluation and makes it the snapshot, replacing the finding IDs of the previous one. */
    readonly publish: (evaluation: Evaluation) => Effect.Effect<Report.Report | undefined>
    /** The latest published evaluation and its report, with the dismissals made since. Undefined before the first one. */
    readonly snapshot: () => Snapshot.Snapshot | undefined
    /** Looks up a violation of the latest report by ID. Undefined when the ID is unknown, expired or already dismissed. */
    readonly resolve: (id: Report.FindingId) => PinnedAssessment<Report.Violation> | "NotDismissible" | undefined
    /** Marks these violations as dismissed in the snapshot and retires their IDs. */
    readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Dismissal["reason"]>) => void
  }
>()("traits/Review/Findings") {}

export const layer = Layer.effect(
  Findings,
  Effect.gen(function* () {
    const nextId = yield* Report.FindingIdGenerator.FindingIdGenerator
    let current = new Map<Report.FindingId, PinnedAssessment<Report.Violation> | "NotDismissible">()
    let snapshot: Snapshot.Snapshot | undefined
    const publish = Effect.fnUntraced(
      function* (evaluation: Evaluation) {
        const report = yield* Report.make(evaluation)
        snapshot = Snapshot.fromEvaluation(evaluation, report)
        current = Report.indexFindings({ report, evaluation, ineligible: "NotDismissible" })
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
          if (finding.verdict._tag !== "Violation") return finding
          const reason = reasons.get(finding.verdict.id)
          return reason === undefined
            ? finding
            : { ...finding, verdict: Report.Verdict.cases.Dismissed.make({ reason }) }
        })
        snapshot = { ...snapshot, report: { ...snapshot.report, findings } }
      }
    }
  })
).pipe(Layer.provide(Report.FindingIdGenerator.layer))
