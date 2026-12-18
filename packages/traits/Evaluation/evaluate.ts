import { Array, Effect, Option, Record, Ref, Result, Schema as S, Stream } from "effect"

import { CurrentBudget } from "../Budget/index.ts"
import { decideCompliance } from "../Decisions/Compliance/decideCompliance.ts"
import { DecisionPolicy } from "../Decisions/DecisionPolicy.ts"
import { InputResolver } from "../Input/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { type ResolvedTrait, TraitResolver } from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as Digest from "../util/Digest.ts"
import { DecisionModelError } from "./DecisionModelError.ts"
import type { Evaluation } from "./Evaluation.ts"
import { makeExclusionCheck } from "./makeExclusionCheck.ts"
import * as SegmentResult from "./SegmentResult.ts"
import * as TraitEvaluation from "./TraitEvaluation.ts"

export const evaluate = Effect.gen(function* () {
  const config = yield* CurrentTraitsConfig
  const traitResolver = yield* TraitResolver
  const inputResolver = yield* InputResolver
  const store = yield* TraitsState.TraitsStateStore
  const budget = yield* CurrentBudget
  const segmenter = yield* Segmenter
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const cached = yield* store.read.pipe(Effect.map(TraitsState.lookup))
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
      Effect.fnUntraced(function* (file) {
        const digest = yield* Digest.digest(S.String)(file.content)
        const settled: Record<string, TraitEvaluation.TraitEvaluation> = {}
        const pending: Array<ResolvedTrait> = []
        for (const { resolved, exclusion } of assessable) {
          const assessment = cached(file.path, digest, resolved)
          const outcome =
            exclusion(file) ??
            (assessment === undefined ? undefined : TraitEvaluation.TraitEvaluation.cases.Assessed.make({ assessment }))
          if (outcome === undefined) {
            pending.push(resolved)
          } else {
            settled[resolved.trait.name] = outcome
          }
        }
        const segments = Array.isArrayNonEmpty(pending) ? yield* Stream.runCollect(segmenter.segment(file)) : []
        return { path: file.path, digest, settled, pending, segments }
      }),
      { concurrency: config.concurrency }
    ),
    Stream.runCollect
  )

  const packs = Array.flatMap(files, (file) => {
    const traits = Array.map(file.pending, (resolved) => resolved.trait)
    return Array.isArrayNonEmpty(traits)
      ? Array.map(
          chunksByWeight(file.segments, {
            maxItems: policy.maxPackSegments,
            maxWeight: policy.maxPackTokens,
            weight: (segment) => counter.count(Segment.content(segment))
          }),
          (segments) => ({ segments, traits })
        )
      : []
  })

  const rejection = yield* Ref.make(Option.none<DecisionModelError>())
  const results = yield* Effect.forEach(
    packs,
    Effect.fnUntraced(function* (pack) {
      const unassessed = (result: SegmentResult.SegmentResult) =>
        Array.map(pack.segments, (segment) => [segment, () => result] as const)
      const remaining = yield* budget.remaining
      if (remaining <= 0) {
        return unassessed(SegmentResult.budgetExhausted)
      }
      const rejected = yield* Ref.get(rejection)
      if (Option.isSome(rejected)) {
        return unassessed(SegmentResult.unavailable)
      }
      return yield* decideCompliance(pack).pipe(
        Effect.tap((assessed) => budget.charge(assessed.spend.cost)),
        Effect.flatMap((assessed) =>
          Effect.forEach(
            pack.segments,
            Effect.fnUntraced(function* (segment, index) {
              const outcomes = assessed.outcomes[index]
              const entries = yield* Effect.forEach(
                pack.traits,
                (trait) =>
                  SegmentResult.fromOutcome(segment, outcomes?.[trait.name], config.threshold).pipe(
                    Effect.map((result) => [trait.name, result] as const)
                  ),
                { concurrency: "unbounded" }
              )
              const byTrait: Record<string, SegmentResult.SegmentResult> = Record.fromEntries(entries)
              return [segment, (name: string) => byTrait[name] ?? SegmentResult.invalid] as const
            }),
            { concurrency: "unbounded" }
          )
        ),
        Effect.catchTags({
          AiError: Effect.fnUntraced(function* (error) {
            const rejected = DecisionModelError.fromAiError(error, config.models.decision)
            if (rejected !== undefined) {
              yield* Ref.set(rejection, Option.some(rejected))
            }
            const result = SegmentResult.fromAiError(error)
            return unassessed(result)
          })
        })
      )
    }),
    { concurrency: config.concurrency }
  )
  const assessed = new Map(Array.flatten(results))

  const evaluated = Array.filterMap(files, (file) => {
    const traits = { ...file.settled }
    if (Array.isArrayNonEmpty(file.segments)) {
      for (const resolved of file.pending) {
        traits[resolved.trait.name] = TraitEvaluation.fromSegmentResults(
          Array.map(file.segments, (segment) => assessed.get(segment)?.(resolved.trait.name) ?? SegmentResult.invalid),
          config.threshold
        )
      }
    }
    return Record.isEmptyRecord(traits)
      ? Result.failVoid
      : Result.succeed([file.path, { digest: file.digest, traits }] as const)
  })
  const evaluation = { traits: selected, files: Record.fromEntries(evaluated) } satisfies Evaluation
  yield* store.update((current) => TraitsState.merge(current, evaluation))
  const rejected = yield* Ref.get(rejection)
  if (Option.isSome(rejected)) {
    return yield* rejected.value
  }
  return evaluation
}).pipe(Effect.withSpan("Evaluation.evaluate"))
