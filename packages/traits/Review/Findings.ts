import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as MutableRef from "effect/MutableRef"

import type { PinnedAssessment } from "../Assessment/index.ts"
import type * as Check from "../Check/index.ts"
import * as Report from "../Report/index.ts"
import type { Reason, WorkspacePath } from "../schema/index.ts"
import * as Snapshot from "./Snapshot.ts"

export class Findings extends Context.Service<
  Findings,
  {
    /** Builds the report for a check result and makes it the snapshot with what the check was narrowed to, replacing the finding IDs of the previous one. */
    readonly publish: (
      checkResult: Check.CheckResult,
      narrowed?: Snapshot.Selection
    ) => Effect.Effect<Report.Report | undefined>
    /** The latest published check result and its report, with the dismissals made since. Undefined before the first one. */
    readonly snapshot: () => Snapshot.Snapshot | undefined
    /** The paths of the latest report's suspicions that no earlier report of the session held for the same file and trait, one for each. */
    readonly fresh: () => ReadonlyArray<WorkspacePath>
    /** Looks up a suspicion of the latest report by ID. Undefined when the ID is unknown, expired or already dismissed. */
    readonly resolve: (id: Report.FindingId) => PinnedAssessment<Report.Suspicion> | "NotDismissible" | undefined
    /** Marks these suspicions as dismissed in the snapshot and retires their IDs. */
    readonly dismiss: (reasons: ReadonlyMap<Report.FindingId, Reason>) => void
  }
>()("traits/Review/Findings") {}

export const layer = Layer.effect(
  Findings,
  Effect.gen(function* () {
    const nextId = yield* Report.FindingIdGenerator.FindingIdGenerator
    const current = MutableRef.make(new Map<Report.FindingId, PinnedAssessment<Report.Suspicion> | "NotDismissible">())
    const snapshot = MutableRef.make<Snapshot.Snapshot | undefined>(undefined)
    const reported = new Set<string>()
    const fresh = MutableRef.make<ReadonlyArray<WorkspacePath>>([])
    const publish = Effect.fnUntraced(
      function* (checkResult: Check.CheckResult, narrowed?: Snapshot.Selection) {
        const report = yield* Report.make(checkResult)
        MutableRef.set(snapshot, Snapshot.fromCheckResult({ checkResult, report, narrowed }))
        MutableRef.set(current, Report.indexFindings({ report, checkResult, ineligible: "NotDismissible" }))
        const suspicions = Array.map(Report.Finding.suspicions(report), ({ path, suspicion }) => ({
          path,
          key: `${path}\0${suspicion.trait}`
        }))
        MutableRef.set(
          fresh,
          Array.map(
            Array.filter(suspicions, (entry) => !reported.has(entry.key)),
            (entry) => entry.path
          )
        )
        for (const entry of suspicions) {
          reported.add(entry.key)
        }
        return report
      },
      Effect.provideService(Report.FindingIdGenerator.FindingIdGenerator, nextId)
    )
    return {
      publish,
      snapshot: () => MutableRef.get(snapshot),
      fresh: () => MutableRef.get(fresh),
      resolve: (id) => MutableRef.get(current).get(id),
      dismiss: (reasons) => {
        const latest = MutableRef.get(snapshot)
        if (latest === undefined || reasons.size === 0) {
          return
        }
        for (const id of reasons.keys()) {
          MutableRef.get(current).delete(id)
        }
        MutableRef.set(snapshot, {
          ...latest,
          report: {
            ...latest.report,
            findings: Array.map(latest.report.findings, (finding) => {
              const { verdict } = finding
              if (verdict._tag !== "Suspicion") {
                return finding
              }
              const reason = reasons.get(verdict.metadata.id)
              if (reason === undefined) {
                return finding
              }
              return { ...finding, verdict: Report.Finding.FindingVerdict.cases.Dismissed.make({ reason }) }
            })
          }
        })
      }
    }
  })
).pipe(Layer.provide(Report.FindingIdGenerator.layer))
