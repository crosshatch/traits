import { Array, Effect, Function, Option, pipe, Record, Ref, Result, Schema as S, Stream } from "effect"

import type { Dispute } from "../Assessment/Dispute.ts"
import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import * as TraitEvaluation from "../EvaluationResult/TraitEvaluation.ts"
import * as Input from "../Input/index.ts"
import * as GlobPatterns from "../schema/GlobPatterns.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import * as RegexPatterns from "../schema/RegexPatterns.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig, type DecisionModel, sameDecisionModel } from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as Digest from "../util/Digest.ts"
import { CheckProgress } from "./CheckProgress.ts"
import { makeOverrideLookup } from "./Disputes/makeOverrideLookup.ts"
import { evaluatePack } from "./evaluatePack.ts"
import * as PreparedTrait from "./PreparedTrait.ts"

const { Assessed, Excluded, Incomplete } = TraitEvaluation.TraitEvaluation.cases

interface Review {
  readonly model: DecisionModel
  readonly lookup: ReturnType<typeof makeOverrideLookup>
  readonly accepted: Array<Dispute>
}

export const evaluate = Effect.fn("Evaluation.evaluate")(function* (previousReview?: Review) {
  const config = yield* CurrentTraitsConfig
  const traitResolver = yield* Trait.TraitResolver
  const inputResolver = yield* Input.InputResolver
  const store = yield* TraitsState.TraitsStateStore
  const segmenter = yield* Segmenter
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const model = config.models.decision
  const review =
    previousReview !== undefined && sameDecisionModel(previousReview.model, model) ? previousReview : undefined
  const state = yield* store.read
  const cached = TraitsState.lookup(state, model, config.threshold)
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
  const progress = yield* CheckProgress
  const plan = Effect.fnUntraced(function* (path: WorkspacePath) {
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
      return { count: 0, run: Effect.succeed(Result.failVoid) }
    }
    const input = yield* inputResolver.read(path)
    const digest = yield* pipe(input.content, Digest.digest(S.String))
    const pending: Array<{
      readonly trait: Trait.ResolvedTrait["trait"]
      readonly previous: ReturnType<Review["lookup"]>
    }> = []
    for (const { resolved, matchesContent } of matched) {
      if (!matchesContent(input.content)) {
        evaluations[resolved.trait.name] = Excluded.make({ by: "content" })
        continue
      }
      const override = review?.lookup(path, digest, resolved, config.threshold)
      if (override?.complete === true) {
        review?.accepted.push(...override.accepted)
        evaluations[resolved.trait.name] = Assessed.make({ assessment: override.assessment })
        continue
      }
      const assessment = cached(path, digest, resolved)
      if (assessment === undefined) pending.push({ trait: resolved.trait, previous: override })
      else evaluations[resolved.trait.name] = Assessed.make({ assessment })
    }
    const segments = Array.isArrayNonEmpty(pending) ? yield* Stream.runCollect(segmenter.segment(input)) : []
    const work = Array.map(pending, ({ trait, previous }) => {
      const saved =
        previous === undefined
          ? undefined
          : Array.map(segments, (segment) => {
              const location = Segment.location(segment)
              return Array.findFirst(previous.assessment.segments, (item) =>
                PositionRange.equivalence(item.location, location)
              )
            })
      const count = saved === undefined ? segments.length : Array.filter(saved, Option.isNone).length
      return { trait, previous, saved, count }
    })
    const run = Effect.gen(function* () {
      if (Array.isArrayNonEmpty(segments)) {
        const ready: Array<PreparedTrait.PreparedTrait> = []
        for (const { trait, previous, saved, count } of work) {
          if (trait.prelude !== undefined) {
            const prior = yield* Ref.get(rejection)
            if (Option.isSome(prior)) {
              progress?.skip(count)
              evaluations[trait.name] = Incomplete.make({
                reason: IncompleteAssessmentReason.cases.ModelUnavailable.make({}),
                ...(previous && { partial: previous.assessment })
              })
              continue
            }
          }
          const prepared = yield* Effect.result(PreparedTrait.make(trait, input))
          if (Result.isFailure(prepared)) {
            progress?.skip(count)
            if (previous !== undefined) review?.accepted.push(...previous.accepted)
            const error = prepared.failure
            if (error._tag === "SchemaError") return yield* error
            const reason =
              error._tag === "BudgetExhausted"
                ? IncompleteAssessmentReason.cases.BudgetExhausted.make({})
                : IncompleteAssessmentReason.cases.PreludeFailed.make({
                    message:
                      error.cause?._tag === "PlatformError"
                        ? `Agent process failed (${error.cause.reason._tag}).`
                        : error.message
                  })
            evaluations[trait.name] = Incomplete.make({ reason, ...(previous && { partial: previous.assessment }) })
          } else if (previous !== undefined) {
            // Retry unfinished segments without asking the model about a disputed finding.
            const results = yield* Effect.forEach(
              segments,
              Effect.fnUntraced(function* (segment, index) {
                const existing = saved?.[index]
                if (existing !== undefined && Option.isSome(existing)) {
                  const location = Segment.location(segment)
                  const dispute = Array.findFirst(previous.accepted, (item) =>
                    PositionRange.equivalence(item.location, location)
                  )
                  if (Option.isSome(dispute)) review?.accepted.push(dispute.value)
                  return Result.succeed(existing.value)
                }
                const [lookup] = yield* evaluatePack({ segments: [segment], traits: [prepared.success] }, rejection)
                return lookup(trait.name)
              }),
              { concurrency: 1 }
            )
            evaluations[trait.name] = TraitEvaluation.fromSegmentResults(results)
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
              Array.map(segmentResults, (lookup) => lookup(trait.name))
            )
          }
        }
      }
      return Record.isEmptyRecord(evaluations)
        ? Result.failVoid
        : Result.succeed([path, { digest, traits: evaluations }] as const)
    })
    return { count: Array.reduce(work, 0, (total, item) => total + item.count), run }
  })
  const options = { concurrency: config.concurrency }
  // Only an interactive pass needs the full denominator before dispatching the first pack.
  const plans = progress === undefined ? undefined : yield* Effect.forEach(paths, plan, options)
  if (plans !== undefined) progress?.planned(Array.reduce(plans, 0, (total, item) => total + item.count))
  const results =
    plans === undefined
      ? yield* Effect.forEach(paths, (path) => plan(path).pipe(Effect.flatMap(({ run }) => run)), options)
      : yield* Effect.forEach(plans, ({ run }) => run, options)
  const files = Array.getSuccesses(results)
  const evaluation = {
    model,
    threshold: config.threshold,
    traits,
    files: Record.fromEntries(files)
  } satisfies Evaluation
  yield* store.update((current) => TraitsState.fromEvaluation(evaluation, current))
  const rejected = yield* Ref.get(rejection)
  if (Option.isSome(rejected)) {
    return yield* rejected.value
  }
  return evaluation
})

export const verifyFixes = Effect.fn("Evaluation.verifyFixes")(function* (
  before: Evaluation,
  disputes: ReadonlyArray<Dispute>
) {
  const accepted: Array<Dispute> = []
  const evaluation = yield* evaluate(
    disputes.length === 0 ? undefined : { model: before.model, lookup: makeOverrideLookup(before, disputes), accepted }
  )
  return { evaluation, accepted }
})

/** Both resolvers share one workspace listing per pass. */
export const fromFs = Effect.provide([Input.layerFromFs, Trait.layerFromFs])
export const evaluateFromFs = () => evaluate().pipe(fromFs)
