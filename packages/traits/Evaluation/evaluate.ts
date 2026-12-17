import { Effect, Record, Schema as S, Stream, type Types } from "effect"

import { CurrentBudget } from "../Budget/index.ts"
import { InputResolver } from "../Input/index.ts"
import { type ResolvedTrait, TraitResolver } from "../Trait/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Digest from "../util/Digest.ts"
import type { Evaluation } from "./Evaluation.ts"
import { IncompleteReason } from "./IncompleteReason.ts"
import { makeExclusionCheck } from "./makeExclusionCheck.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

const { Assessed, Incomplete } = TraitEvaluation.cases

export interface EvaluateInput {
  readonly concurrency: Types.Concurrency
}

export const evaluate = Effect.fn("Evaluation.evaluate")(function* (input: EvaluateInput) {
  const traitResolver = yield* TraitResolver
  const inputResolver = yield* InputResolver
  const store = yield* TraitsLock.TraitsLockStore
  const budget = yield* CurrentBudget
  const remaining = yield* budget.remaining
  const cached = yield* store.read.pipe(Effect.map(TraitsLock.lookup))
  const selected = yield* Stream.runCollect(traitResolver.traits)
  const assessable: Array<{
    readonly resolved: ResolvedTrait
    readonly exclusion: ReturnType<typeof makeExclusionCheck>
  }> = []
  for (const resolved of selected) {
    // A trait without an assertion only offers guidance, so there is nothing to assess.
    if (resolved.trait.assertion !== undefined) {
      assessable.push({ resolved, exclusion: makeExclusionCheck(resolved.trait) })
    }
  }
  const files = yield* inputResolver.inputs.pipe(
    Stream.mapEffect(
      Effect.fnUntraced(function* (input) {
        const digest = yield* Digest.digest(S.String)(input.content)
        const traits: Record<string, TraitEvaluation> = {}
        for (const { resolved, exclusion } of assessable) {
          const assessment = cached(input.path, digest, resolved)
          traits[resolved.trait.name] =
            exclusion(input) ??
            (assessment === undefined
              ? // Pending the segment and model assessment implementation.
                Incomplete.make({
                  reason:
                    remaining > 0
                      ? IncompleteReason.cases.ModelUnavailable.make({})
                      : IncompleteReason.cases.BudgetExhausted.make({})
                })
              : Assessed.make({ assessment }))
        }
        return [input.path, { digest, traits }] as const
      }),
      { concurrency: input.concurrency }
    ),
    Stream.filter(([, file]) => !Record.isEmptyRecord(file.traits)),
    Stream.runCollect
  )
  const evaluation = { traits: selected, files: Record.fromEntries(files) } satisfies Evaluation
  yield* store.update((current) => TraitsLock.merge(current, evaluation))
  return evaluation
})
