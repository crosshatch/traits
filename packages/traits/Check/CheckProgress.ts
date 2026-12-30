import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"

import { isSuspicious } from "../Assessment/index.ts"
import type { WorkspacePath } from "../schema/index.ts"
import type { Segment } from "../Segmentation/Segment.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as ConformanceDecision from "./Conformance/ConformanceDecision.ts"
import type * as Conformance from "./Conformance/decideConformance.ts"

export interface Check {
  readonly segment: Segment
  readonly trait: WorkspacePath
}

/** One observer per check pass. A check can settle without a request (e.g. after the provider rejects an earlier one). */
export class CheckProgress extends Context.Reference<
  | {
      readonly planned: (total: number) => void
      readonly start: (checks: ReadonlyArray<Check>) => void
      readonly finish: (checks: ReadonlyArray<Check>, suspicions: ReadonlyArray<Check>) => void
      readonly skip: (count: number) => void
    }
  | undefined
>("traits/Check/CheckProgress", { defaultValue: () => undefined }) {}

/** Retire checks as each request returns, then clear any left by failure or interruption. */
export const trackPack =
  (pack: Conformance.Question) =>
  <A extends { readonly outcomes: Readonly<Record<string, ConformanceDecision.ConformanceOutcome>> }, E, R>(
    batches: Stream.Stream<A, E, R>
  ) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const progress = yield* CheckProgress
        if (progress === undefined) {
          return batches
        }

        const { threshold } = yield* CurrentTraitsConfig
        const isSuspicion = isSuspicious(threshold)
        const pending = new Map<string, Check>()
        Array.forEach(pack.segments, (segment, id) => {
          Array.forEach(pack.traits, (trait, index) => {
            pending.set(ConformanceDecision.key(id, index), { segment, trait: trait.pin.path })
          })
        })
        const finish = Effect.fnUntraced(function* ({ outcomes }: A) {
          const checks: Array<Check> = []
          const suspicions: Array<Check> = []
          for (const [name, outcome] of Record.toEntries(outcomes)) {
            const check = pending.get(name)
            if (check === undefined) {
              continue
            }
            const result = yield* SegmentResult.fromOutcome(check.segment, outcome)
            if (Result.isSuccess(result) && isSuspicion(result.success)) {
              suspicions.push(check)
            }
            checks.push(check)
          }
          for (const name of Record.keys(outcomes)) {
            pending.delete(name)
          }
          if (Array.isReadonlyArrayNonEmpty(checks)) {
            progress.finish(checks, suspicions)
          }
        })

        progress.start(Array.fromIterable(pending.values()))
        return batches.pipe(
          Stream.tap(finish),
          Stream.ensuring(
            Effect.sync(() => {
              if (pending.size > 0) {
                progress.finish(Array.fromIterable(pending.values()), [])
              }
            })
          )
        )
      })
    )
