import { Array, Context, Effect, Layer } from "effect"

import type { PinnedAssessment } from "../Assessment/Assessment.ts"
import type { Dismissal } from "../Assessment/Dismissal.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as FindingIdGenerator from "../Report/FindingIdGenerator.ts"
import * as Report from "../Report/index.ts"
import * as Snapshot from "./Snapshot.ts"

export class Findings extends Context.Service<
  Findings,
  {
    readonly publish: (evaluation: Evaluation) => Effect.Effect<Report.Report | undefined>
    readonly snapshot: () => Snapshot.Snapshot | undefined
    readonly resolve: (id: Report.FindingId) => PinnedAssessment<Report.Violation> | "NotDismissible" | undefined
    readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Dismissal["reason"]>) => void
  }
>()("traits/Review/Findings") {}

export const layer = Layer.effect(
  Findings,
  Effect.gen(function* () {
    const nextId = yield* FindingIdGenerator.FindingIdGenerator
    let current = new Map<Report.FindingId, PinnedAssessment<Report.Violation> | "NotDismissible">()
    let snapshot: Snapshot.Snapshot | undefined
    const publish = Effect.fnUntraced(
      function* (evaluation: Evaluation) {
        const report = yield* Report.make(evaluation)
        snapshot = Snapshot.fromEvaluation(evaluation, report)
        current = Report.indexFindings({ report, evaluation, ineligible: "NotDismissible" })
        return report
      },
      Effect.provideService(FindingIdGenerator.FindingIdGenerator, nextId)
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
).pipe(Layer.provide(FindingIdGenerator.layer))
