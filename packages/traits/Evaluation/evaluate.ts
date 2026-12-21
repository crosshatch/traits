import { Array, Effect, Function, Option, Predicate, Record, Ref, Result, Stream } from "effect"

import type * as Assessment from "../Assessment/Assessment.ts"
import { IncompleteAssessmentReason } from "../Assessment/IncompleteAssessmentReason.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import { DecisionPolicy } from "../Decision/DecisionPolicy.ts"
import type { Evaluation } from "../EvaluationResult/Evaluation.ts"
import type { FileEvaluation } from "../EvaluationResult/FileEvaluation.ts"
import type { SegmentResult } from "../EvaluationResult/SegmentResult.ts"
import * as TraitEvaluation from "../EvaluationResult/TraitEvaluation.ts"
import * as Input from "../Input/index.ts"
import * as GlobPatterns from "../schema/GlobPatterns.ts"
import * as PositionRange from "../schema/PositionRange.ts"
import * as RegexPatterns from "../schema/RegexPatterns.ts"
import type { WorkspacePath } from "../schema/WorkspacePath.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import { CheckProgress } from "./CheckProgress.ts"
import { evaluatePack } from "./evaluatePack.ts"
import * as PreparedTrait from "./PreparedTrait.ts"

const { Assessed, Excluded, Incomplete } = TraitEvaluation.TraitEvaluation.cases

export const evaluate = Effect.fn("Evaluation.evaluate")(function* () {
  const config = yield* CurrentTraitsConfig
  const traitResolver = yield* Trait.TraitResolver
  const inputResolver = yield* Input.InputResolver
  const store = yield* AssessmentStore.AssessmentStore
  const segmenter = yield* Segmenter
  const policy = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const model = config.models.decision
  const traits = yield* traitResolver.traits
  const traitPaths = new Set(Array.map(traits, ({ file }) => file.path))
  const assessable: Array<{
    readonly resolved: Input.ResolvedFile<Trait.Trait>
    readonly matchesPath: (path: string) => boolean
    readonly matchesContent: (content: string) => boolean
  }> = []
  for (const resolved of traits) {
    const { assertion, path, content } = resolved.content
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
  const paths = assessable.length === 0 ? [] : yield* inputResolver.paths
  // Unread files all share the same path exclusions.
  const excludedByPath = Excluded.make({ by: "path" })
  const excluded: FileEvaluation = {
    traits: Record.fromIterableWith(assessable, ({ resolved }) => [resolved.file.path, excludedByPath])
  }
  // Count file/trait pairs, including pairs completed entirely from cache.
  let cachedAssessments = 0
  let pendingAssessments = 0
  let completedFromPending = 0
  const progress = yield* CheckProgress
  const plan = Effect.fnUntraced(function* (path: WorkspacePath) {
    const evaluations: Record<WorkspacePath, TraitEvaluation.TraitEvaluation> = {}
    const matched: typeof assessable = []
    for (const candidate of assessable) {
      if ((candidate.resolved.content.meta !== true || traitPaths.has(path)) && candidate.matchesPath(path)) {
        matched.push(candidate)
      } else {
        evaluations[candidate.resolved.file.path] = excludedByPath
      }
    }
    if (!Array.isArrayNonEmpty(matched)) {
      return { count: 0, run: Effect.succeed([path, excluded] as const) }
    }
    const input = yield* inputResolver.read(path)
    const file = yield* Input.pin(input)
    const pending: Array<{
      readonly resolved: Input.ResolvedFile<Trait.Trait>
      readonly partial: Assessment.Assessment | undefined
    }> = []
    const target = { model, file }
    const applicable = Array.flatMap(matched, ({ resolved, matchesContent }) => {
      if (matchesContent(input.content)) return [resolved]
      evaluations[resolved.file.path] = Excluded.make({ by: "content" })
      return []
    })
    // Trait examples and frontmatter must have been evaluated together when they fit.
    const traitSegments =
      traitPaths.has(path) && applicable.length > 0 ? yield* Stream.runCollect(segmenter.segment(input)) : undefined
    const traitLocations = traitSegments && Array.map(traitSegments, Segment.location)
    const cached = yield* store.lookup(target, config.threshold, applicable, traitLocations)
    for (const resolved of applicable) {
      const saved = cached(resolved)
      if (saved?.complete === true) {
        cachedAssessments++
        evaluations[resolved.file.path] = Assessed.make({ assessment: saved.assessment })
      } else {
        pending.push({ resolved, partial: saved?.assessment })
      }
    }
    const segments = Array.isArrayNonEmpty(pending)
      ? (traitSegments ?? (yield* Stream.runCollect(segmenter.segment(input))))
      : []
    const locations = traitLocations ?? Array.map(segments, Segment.location)
    const work = Array.map(pending, ({ resolved, partial }) => {
      const results: Array<SegmentResult | undefined> = Array.map(locations, (location) => {
        if (partial === undefined) return undefined
        const match = Array.findFirst(partial.segments, (item) => PositionRange.equivalence(item.location, location))
        return Option.isSome(match) ? Result.succeed(match.value) : undefined
      })
      const count = Array.filter(results, Predicate.isUndefined).length
      return { resolved, partial, results, count }
    })
    // Only batch adjacent segments that need the same traits.
    const indexed = Array.map(segments, (segment, index) => ({ segment, index }))
    const groups = Array.isArrayNonEmpty(indexed)
      ? Array.groupWith(indexed, (a, b) =>
          Array.every(work, ({ results }) => (results[a.index] === undefined) === (results[b.index] === undefined))
        )
      : []
    const packs = Array.flatMap(groups, (group) =>
      chunksByWeight(group, {
        maxItems: policy.maxPackSegments,
        maxWeight: policy.maxPackTokens,
        weight: ({ segment }) => counter.count(Segment.content(segment))
      })
    )
    const run = Effect.gen(function* () {
      if (Array.isArrayNonEmpty(segments)) {
        pendingAssessments += work.length
        const ready: Array<{ readonly item: (typeof work)[number]; readonly prepared: PreparedTrait.PreparedTrait }> =
          []
        for (const item of work) {
          const { resolved, partial, count } = item
          if (resolved.content.prelude !== undefined) {
            const prior = yield* Ref.get(rejection)
            if (Option.isSome(prior)) {
              progress?.skip(count)
              evaluations[resolved.file.path] = Incomplete.make({
                reason: IncompleteAssessmentReason.cases.ModelUnavailable.make({}),
                ...(partial && { partial })
              })
              continue
            }
          }
          const prepared = yield* Effect.result(PreparedTrait.make(resolved.content, input))
          if (Result.isFailure(prepared)) {
            progress?.skip(count)
            const error = prepared.failure
            if (
              error._tag === "SchemaError" ||
              error._tag === "DatabaseError" ||
              (error._tag === "AllowanceError" && error.reason._tag !== "Exhausted")
            )
              return yield* error
            const reason =
              error._tag === "AllowanceError"
                ? IncompleteAssessmentReason.cases.AllowanceExhausted.make({})
                : IncompleteAssessmentReason.cases.PreludeFailed.make({
                    message:
                      error.reason._tag === "ProcessFailed"
                        ? `Agent process failed (${error.reason.cause.reason._tag}).`
                        : error.message
                  })
            evaluations[resolved.file.path] = Incomplete.make({ reason, ...(partial && { partial }) })
          } else {
            ready.push({ item, prepared: prepared.success })
          }
        }
        for (const pack of packs) {
          const start = pack[0].index
          const asking = Array.filter(ready, ({ item }) => item.results[start] === undefined)
          if (!Array.isArrayNonEmpty(asking)) continue
          const lookups = yield* evaluatePack(
            {
              segments: Array.map(pack, ({ segment }) => segment),
              traits: Array.map(asking, ({ prepared }) => prepared)
            },
            rejection
          )
          // Each request is saved as it returns, so an interrupted run asks only for what is still missing.
          yield* store.record(
            target,
            Array.map(asking, ({ item: { resolved, results } }) => {
              const fresh = Array.flatMap(lookups, (lookup, offset) => {
                const result = lookup(resolved.content.name)
                results[start + offset] = result
                return Result.isSuccess(result) ? [result.success] : []
              })
              return {
                resolved,
                segments: fresh,
                complete: Array.every(results, (result) => result !== undefined && Result.isSuccess(result))
              }
            })
          )
        }
        for (const {
          item: { resolved, results }
        } of ready) {
          const outcome = TraitEvaluation.fromSegmentResults(Array.filter(results, Predicate.isNotUndefined))
          evaluations[resolved.file.path] = outcome
          if (outcome._tag === "Assessed") completedFromPending++
        }
      }
      return [path, { digest: file.digest, traits: evaluations }] as const
    })
    return { count: Array.reduce(work, 0, (total, item) => total + item.count), run }
  })
  const options = { concurrency: config.concurrency }
  // Only an interactive pass needs the full denominator before dispatching the first pack.
  const plans = progress === undefined ? undefined : yield* Effect.forEach(paths, plan, options)
  if (plans !== undefined) progress?.planned(Array.reduce(plans, 0, (total, item) => total + item.count))
  const files =
    plans === undefined
      ? yield* Effect.forEach(paths, (path) => plan(path).pipe(Effect.flatMap(({ run }) => run)), options)
      : yield* Effect.forEach(plans, ({ run }) => run, options)
  const evaluation = {
    model,
    threshold: config.threshold,
    traits,
    files: Record.fromEntries(files)
  } satisfies Evaluation
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.TraitsAssessmentsCached]: cachedAssessments,
    [TelemetryConstants.TraitsAssessmentsCompleted]: cachedAssessments + completedFromPending,
    [TelemetryConstants.TraitsAssessmentsIncomplete]: pendingAssessments - completedFromPending
  })
  const rejected = yield* Ref.get(rejection)
  if (Option.isSome(rejected)) {
    return yield* rejected.value
  }
  return evaluation
})

/** Both resolvers share one workspace listing per pass. */
export const fromFs = Effect.provide([Input.layerFromFs, Trait.layerFromFs])
export const evaluateFromFs = () => evaluate().pipe(fromFs)
