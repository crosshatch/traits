import { Effect, Record, Schema as S, Stream } from "effect"

import { InputResolver } from "../Input/index.ts"
import { type ResolvedTrait, TraitResolver } from "../Trait/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Digest from "../util/Digest.ts"
import type { Evaluation } from "./Evaluation.ts"
import * as EvaluationContext from "./EvaluationContext.ts"
import type { FileEvaluation } from "./FileEvaluation.ts"
import { IncompleteReason } from "./IncompleteReason.ts"
import { makeExclusionCheck } from "./makeExclusionCheck.ts"
import { TraitEvaluation } from "./TraitEvaluation.ts"

const { Assessed, Incomplete } = TraitEvaluation.cases

export interface EvaluateInput {
  readonly budget?: number | undefined
}

export const evaluate = Effect.fn("Evaluation.evaluate")(
  function* (_input: EvaluateInput) {
    const traitResolver = yield* TraitResolver
    const inputResolver = yield* InputResolver
    const store = yield* TraitsLock.TraitsLockStore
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
    const files = new Map<string, FileEvaluation>()
    yield* Stream.runForEach(
      inputResolver.inputs,
      Effect.fnUntraced(function* (input) {
        const digest = yield* Digest.digest(S.String)(input.content)
        const outcomes = new Map<string, TraitEvaluation>()
        for (const { resolved, exclusion } of assessable) {
          const excluded = exclusion(input)
          if (excluded !== undefined) {
            outcomes.set(resolved.trait.name, excluded)
            continue
          }
          const assessment = cached(input.path, digest, resolved)
          outcomes.set(
            resolved.trait.name,
            assessment === undefined
              ? // Pending the segment and model assessment implementation.
                Incomplete.make({ reason: IncompleteReason.cases.ModelUnavailable.make({}) })
              : Assessed.make({ assessment })
          )
        }
        if (outcomes.size > 0) {
          files.set(input.path, { digest, traits: Record.fromEntries(outcomes) })
        }
      })
    )
    const evaluation = { traits: selected, files: Record.fromEntries(files) } satisfies Evaluation
    yield* store.update((current) => TraitsLock.merge(current, evaluation))
    return evaluation
  },
  (effect, input) => Effect.provide(effect, EvaluationContext.layer(input))
)
