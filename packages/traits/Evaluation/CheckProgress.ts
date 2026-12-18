import { Array, Context, Effect, Record, Stream } from "effect"

import type { Segment } from "../Segmentation/Segment.ts"
import * as ComplianceDecision from "./Compliance/ComplianceDecision.ts"
import type * as Compliance from "./Compliance/decideCompliance.ts"

export interface Check {
  readonly segment: Segment
  readonly trait: string
}

/** One observer per evaluation pass. A check can settle without a request (e.g. a failed prelude). */
export class CheckProgress extends Context.Reference<
  | {
      readonly planned: (total: number) => void
      readonly start: (checks: ReadonlyArray<Check>) => void
      readonly finish: (checks: ReadonlyArray<Check>) => void
      readonly skip: (count: number) => void
    }
  | undefined
>("traits/Evaluation/CheckProgress", { defaultValue: () => undefined }) {}

/** Retire checks as each request returns, then clear any left by failure or interruption. */
export const trackPack =
  (pack: Compliance.Question) =>
  <A extends { readonly outcomes: Readonly<Record<string, unknown>> }, E, R>(batches: Stream.Stream<A, E, R>) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const progress = yield* CheckProgress
        if (progress === undefined) return batches

        const pending = new Map<string, Check>()
        Array.forEach(pack.segments, (segment, id) => {
          for (const { trait } of pack.traits)
            pending.set(ComplianceDecision.key(id, trait.name), { segment, trait: trait.name })
        })
        const finish = ({ outcomes }: A) =>
          Effect.sync(() => {
            const checks: Array<Check> = []
            for (const name of Record.keys(outcomes)) {
              const check = pending.get(name)
              if (check === undefined) continue
              pending.delete(name)
              checks.push(check)
            }
            if (checks.length > 0) progress.finish(checks)
          })

        progress.start(Array.fromIterable(pending.values()))
        return batches.pipe(
          Stream.tap(finish),
          Stream.ensuring(
            Effect.sync(() => {
              if (pending.size > 0) progress.finish(Array.fromIterable(pending.values()))
            })
          )
        )
      })
    )
