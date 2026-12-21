import { Array, Context, Effect, Record, Result, Stream } from "effect"

import { violates } from "../Assessment/SegmentAssessment.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import type { Segment } from "../Segmentation/Segment.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as ComplianceDecision from "./Compliance/ComplianceDecision.ts"
import type * as Compliance from "./Compliance/decideCompliance.ts"
import { segmentResultFromOutcome } from "./Compliance/segmentResultFromOutcome.ts"

export interface Check {
  readonly segment: Segment
  readonly trait: WorkspacePath
}

/** One observer per evaluation pass. A check can settle without a request (e.g. a failed prelude). */
export class CheckProgress extends Context.Reference<
  | {
      readonly planned: (total: number) => void
      readonly start: (checks: ReadonlyArray<Check>) => void
      readonly finish: (checks: ReadonlyArray<Check>, violations: ReadonlyArray<Check>) => void
      readonly skip: (count: number) => void
    }
  | undefined
>("traits/Evaluation/CheckProgress", { defaultValue: () => undefined }) {}

/** Retire checks as each request returns, then clear any left by failure or interruption. */
export const trackPack =
  (pack: Compliance.Question) =>
  <A extends { readonly outcomes: Readonly<Record<string, ComplianceDecision.ComplianceOutcome>> }, E, R>(
    batches: Stream.Stream<A, E, R>
  ) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const progress = yield* CheckProgress
        if (progress === undefined) return batches

        const { threshold } = yield* CurrentTraitsConfig
        const isViolation = violates(threshold)
        const pending = new Map<string, Check>()
        Array.forEach(pack.segments, (segment, id) => {
          Array.forEach(pack.traits, ({ resolved }, index) => {
            pending.set(ComplianceDecision.key(id, index), { segment, trait: resolved.file.path })
          })
        })
        const finish = Effect.fnUntraced(function* ({ outcomes }: A) {
          const checks: Array<Check> = []
          const violations: Array<Check> = []
          for (const [name, outcome] of Record.toEntries(outcomes)) {
            const check = pending.get(name)
            if (check === undefined) continue
            const result = yield* segmentResultFromOutcome(check.segment, outcome)
            if (Result.isSuccess(result) && isViolation(result.success)) violations.push(check)
            checks.push(check)
          }
          for (const name of Record.keys(outcomes)) pending.delete(name)
          if (checks.length > 0) progress.finish(checks, violations)
        })

        progress.start(Array.fromIterable(pending.values()))
        return batches.pipe(
          Stream.tap(finish),
          Stream.ensuring(
            Effect.sync(() => {
              if (pending.size > 0) progress.finish(Array.fromIterable(pending.values()), [])
            })
          )
        )
      })
    )
