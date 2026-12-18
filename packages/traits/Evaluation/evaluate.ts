import { Array, Effect, Function, Option, Record, Ref, Result, Schema as S, Stream } from "effect"

import { DecisionPolicy } from "../Decisions/DecisionPolicy.ts"
import * as Input from "../Input/index.ts"
import * as GlobPatterns from "../schema/GlobPatterns.ts"
import * as RegexPatterns from "../schema/RegexPatterns.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as Digest from "../util/Digest.ts"
import type { DecisionModelError } from "./DecisionModelError.ts"
import { blockedBy, evaluatePack } from "./evaluatePack.ts"
import type { Evaluation } from "./Evaluation.ts"
import * as PreparedTrait from "./PreparedTrait.ts"
import * as TraitEvaluation from "./TraitEvaluation.ts"

const { Assessed, Excluded, Incomplete } = TraitEvaluation.TraitEvaluation.cases

export const evaluate = Effect.gen(function* () {
  const config = yield* CurrentTraitsConfig
  const traitResolver = yield* Trait.TraitResolver
  const inputResolver = yield* Input.InputResolver
  const store = yield* TraitsState.TraitsStateStore
  const segmenter = yield* Segmenter
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const cached = yield* store.read.pipe(Effect.map(TraitsState.lookup))
  const traits = yield* traitResolver.traits
  const assessable: Array<{
    readonly resolved: Trait.ResolvedTrait
    readonly matchesPath: (path: string) => boolean
    readonly matchesContent: (content: string) => boolean
  }> = []
  for (const resolved of traits) {
    const { assertion, path, content } = resolved.trait
    // A trait without an assertion only offers guidance, so there is nothing to assess.
    if (assertion !== undefined) {
      assessable.push({
        resolved,
        matchesPath: path === undefined ? Function.constTrue : GlobPatterns.matcher(path),
        matchesContent: content === undefined ? Function.constTrue : RegexPatterns.matcher(content)
      })
    }
  }

  const rejection = yield* Ref.make(Option.none<DecisionModelError>())
  const paths = yield* inputResolver.paths
  const files = yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (path) {
      const evaluations: Record<string, TraitEvaluation.TraitEvaluation> = {}
      const matched: typeof assessable = []
      for (const candidate of assessable) {
        if (candidate.matchesPath(path)) {
          matched.push(candidate)
        } else {
          evaluations[candidate.resolved.trait.name] = Excluded.make({ by: "path" })
        }
      }
      if (!Array.isArrayNonEmpty(matched)) {
        return Result.failVoid
      }
      const input = yield* inputResolver.read(path)
      const digest = yield* Digest.digest(S.String)(input.content)
      const pending: Array<Trait.ResolvedTrait["trait"]> = []
      for (const { resolved, matchesContent } of matched) {
        const assessment = cached(path, digest, resolved)
        if (!matchesContent(input.content)) {
          evaluations[resolved.trait.name] = Excluded.make({ by: "content" })
        } else if (assessment === undefined) {
          pending.push(resolved.trait)
        } else {
          evaluations[resolved.trait.name] = Assessed.make({ assessment })
        }
      }
      const segments = Array.isArrayNonEmpty(pending) ? yield* Stream.runCollect(segmenter.segment(input)) : []
      if (Array.isArrayNonEmpty(segments)) {
        const ready: Array<PreparedTrait.PreparedTrait> = []
        for (const trait of pending) {
          if (trait.prelude !== undefined) {
            const reason = yield* blockedBy(rejection)
            if (reason !== undefined) {
              evaluations[trait.name] = Incomplete.make({ reason })
              continue
            }
          }
          const prepared = yield* Effect.result(PreparedTrait.make(trait, input))
          if (Result.isFailure(prepared)) {
            evaluations[trait.name] = Incomplete.make({ reason: prepared.failure })
          } else {
            ready.push(prepared.success)
          }
        }
        if (Array.isArrayNonEmpty(ready)) {
          const results = yield* Effect.forEach(
            chunksByWeight(segments, {
              maxItems: policy.maxPackSegments,
              maxWeight: policy.maxPackTokens,
              weight: (segment) => counter.count(Segment.content(segment))
            }),
            (chunk) => evaluatePack({ segments: chunk, traits: ready }, rejection),
            { concurrency: 1 }
          )
          const segmentResults = Array.flatten(results)
          for (const { trait } of ready) {
            evaluations[trait.name] = TraitEvaluation.fromSegmentResults(
              Array.map(segmentResults, (lookup) => lookup(trait.name)),
              config.threshold
            )
          }
        }
      }
      return Record.isEmptyRecord(evaluations)
        ? Result.failVoid
        : Result.succeed([path, { digest, traits: evaluations }] as const)
    }),
    { concurrency: config.concurrency }
  ).pipe(Effect.map(Array.getSuccesses))
  const evaluation = { traits, files: Record.fromEntries(files) } satisfies Evaluation
  yield* store.update((current) => TraitsState.fromEvaluation(evaluation, current))
  const rejected = yield* Ref.get(rejection)
  if (Option.isSome(rejected)) {
    return yield* rejected.value
  }
  return evaluation
}).pipe(Effect.withSpan("Evaluation.evaluate"))

/** Both resolvers share one workspace listing for this pass. Verification gets a fresh listing. */
export const evaluateFromFs = evaluate.pipe(Effect.provide([Input.layerFromFs, Trait.layerFromFs]))
