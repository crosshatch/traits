import * as Array from "effect/Array"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import { flow, pipe } from "effect/Function"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"

import { type Assessment, AssessmentStore, IncompleteAssessmentReason } from "../Assessment/index.ts"
import { DecisionPolicy } from "../Decision/index.ts"
import * as Input from "../Input/index.ts"
import type { ProviderError } from "../Provider/index.ts"
import { FilePin, GlobPatterns, PositionRange, type ResolvedFile, type WorkspacePath } from "../schema/index.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { Segmenter } from "../Segmentation/Segmenter.ts"
import { TokenCounter } from "../Segmentation/TokenCounter.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { detect } from "../Tension/detect.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { chunksByWeight } from "../util/chunksByWeight.ts"
import * as AssessableTrait from "./AssessableTrait.ts"
import { checkPack } from "./checkPack.ts"
import { CheckProgress } from "./CheckProgress.ts"
import type { CheckResult } from "./CheckResult/CheckResult.ts"
import { FileRead, FileResult } from "./CheckResult/FileResult.ts"
import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as TraitResult from "./CheckResult/TraitResult.ts"
import * as CheckSelection from "./CheckSelection.ts"
import * as PreparedTrait from "./PreparedTrait.ts"

/** A trait whose assessment of a file is not complete, with what is saved of it. */
interface PendingTrait {
  readonly resolved: ResolvedFile.ResolvedFile<Trait.Trait>
  readonly partial: Assessment | undefined
}

/** A pending trait with a result for each of the file's segments, where one is saved. */
interface PendingResults {
  readonly trait: PendingTrait
  readonly results: Array<SegmentResult.SegmentResult | undefined>
  /** How many segments have no saved result. */
  readonly count: number
}

export const check = Effect.gen(function* () {
  const { models, threshold, concurrency, oversized } = yield* CurrentTraitsConfig
  const { maxBytes } = yield* Input.InputPolicy
  const allowed = GlobPatterns.covering(oversized)
  const segmenter = yield* Segmenter
  const { maxPackSegments, maxPackTokens } = yield* DecisionPolicy
  const counter = yield* TokenCounter
  const model = models.decision
  const { files, traits } = yield* CheckSelection.CheckSelection
  const defined = yield* Trait.traits
  if (traits !== undefined) {
    const patterns = CheckSelection.unmatched(
      traits,
      Array.map(defined, (trait) => trait.pin.path)
    )
    if (Array.isArrayNonEmpty(patterns)) {
      return yield* CheckSelection.UnmatchedTraitSelectionError.make({ patterns })
    }
  }
  const selected = CheckSelection.selects(traits)
  const assessable = pipe(
    defined,
    Array.filter((trait) => selected(trait.pin.path)),
    Array.map(AssessableTrait.make),
    Array.getSomes
  )

  const { tensions, counts } = yield* detect({ traits: defined })
  const contradictions = Array.filter(tensions, (tension) => tension.relation === "contradiction")
  const contradicting = new Set(
    Array.flatMap(contradictions, (contradiction) => [contradiction.first, contradiction.second])
  )
  const rejection = yield* Deferred.make<never, ProviderError>()
  const paths = Array.isReadonlyArrayEmpty(assessable)
    ? []
    : yield* Effect.map(Input.select, Array.filter(CheckSelection.selects(files)))
  // Unread files all share the same path exclusions.
  const excludedByPath = TraitResult.TraitResult.cases.Excluded.make({ by: "path" })
  const excludedByContent = TraitResult.TraitResult.cases.Excluded.make({ by: "content" })
  const excludedByBaseline = TraitResult.TraitResult.cases.Excluded.make({ by: "baseline" })
  const excludedBySize = TraitResult.TraitResult.cases.Excluded.make({ by: "size" })
  const unreadTraits = Record.fromIterableWith(assessable, (trait) => [trait.resolved.pin.path, excludedByPath])
  // Count file/trait pairs, including pairs completed entirely from cache.
  let cachedAssessments = 0
  let pendingAssessments = 0
  let completedFromPending = 0
  const progress = yield* CheckProgress
  const plan = Effect.fnUntraced(function* (path: WorkspacePath) {
    const traitResults: Record<WorkspacePath, TraitResult.TraitResult> = {}
    const matched: typeof assessable = []
    for (const candidate of assessable) {
      if (candidate.matchesPath(path)) {
        matched.push(candidate)
      } else {
        traitResults[candidate.resolved.pin.path] = excludedByPath
      }
    }
    if (!Array.isArrayNonEmpty(matched)) {
      return {
        count: 0,
        run: Effect.succeed([
          path,
          FileResult.make({ read: FileRead.cases.Unread.make({}), traits: unreadTraits })
        ] as const)
      }
    }
    if (!allowed(path)) {
      const bytes = yield* Input.size(path)
      if (bytes > maxBytes) {
        for (const { resolved } of matched) {
          traitResults[resolved.pin.path] = excludedBySize
        }
        return {
          count: 0,
          run: Effect.succeed([
            path,
            FileResult.make({ read: FileRead.cases.Oversized.make({ bytes, limit: maxBytes }), traits: traitResults })
          ] as const)
        }
      }
    }
    const input = yield* Input.read(path)
    const file = yield* FilePin.fromInput(input)
    const pending: Array<PendingTrait> = []
    const target = { model, file }
    const applicable = Array.flatMap(matched, ({ resolved, matchesContent }) => {
      if (!matchesContent(input.content)) {
        traitResults[resolved.pin.path] = excludedByContent
        return []
      }
      if (contradicting.has(resolved.pin.path)) {
        traitResults[resolved.pin.path] = TraitResult.TraitResult.cases.Contradicting.make({})
        return []
      }
      return [resolved]
    })
    const cached = yield* AssessmentStore.lookup({ target, threshold, traits: applicable })
    for (const resolved of applicable) {
      const saved = cached(resolved)
      if (saved === "baselined") {
        traitResults[resolved.pin.path] = excludedByBaseline
      } else if (saved?.complete === true) {
        cachedAssessments++
        traitResults[resolved.pin.path] = TraitResult.TraitResult.cases.Assessed.make({
          assessment: saved.assessment
        })
      } else {
        pending.push({ resolved, partial: saved?.assessment })
      }
    }
    const segments = Array.isArrayNonEmpty(pending) ? yield* segmenter.segment(input).pipe(Stream.runCollect) : []
    const locations = Array.map(segments, flow(Segment.location, PositionRange.key))
    const work = Array.map(pending, (trait): PendingResults => {
      const saved = trait.partial === undefined ? undefined : PositionRange.index(trait.partial.segments)
      const results: Array<SegmentResult.SegmentResult | undefined> = Array.map(locations, (location) => {
        const match = saved?.get(location)
        return match === undefined ? undefined : Result.succeed(match)
      })
      return { trait, results, count: Array.filter(results, Predicate.isUndefined).length }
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
        maxItems: maxPackSegments,
        maxWeight: maxPackTokens,
        weight: (entry) => pipe(entry.segment, Segment.content, counter.count)
      })
    )
    const run = Effect.gen(function* () {
      if (Array.isArrayNonEmpty(segments)) {
        pendingAssessments += work.length
        const ready: Array<{ readonly item: PendingResults; readonly prepared: PreparedTrait.PreparedTrait }> = []
        for (const item of work) {
          const {
            trait: { resolved, partial },
            count
          } = item
          if (resolved.content.prelude !== undefined && (yield* Deferred.isDone(rejection))) {
            progress?.skip(count)
            traitResults[resolved.pin.path] = TraitResult.TraitResult.cases.Incomplete.make({
              reason: IncompleteAssessmentReason.IncompleteAssessmentReason.cases.ModelUnavailable.make({}),
              ...(partial && { partial })
            })
            continue
          }
          const prepared = yield* PreparedTrait.make(resolved, input).pipe(
            Effect.tapError(() => Effect.sync(() => progress?.skip(count)))
          )
          if (Result.isFailure(prepared)) {
            progress?.skip(count)
            traitResults[resolved.pin.path] = TraitResult.TraitResult.cases.Incomplete.make({
              reason: prepared.failure,
              ...(partial && { partial })
            })
          } else {
            ready.push({ item, prepared: prepared.success })
          }
        }
        for (const pack of packs) {
          const start = pack[0].index
          const asking = Array.filter(ready, (entry) => entry.item.results[start] === undefined)
          if (!Array.isArrayNonEmpty(asking)) {
            continue
          }
          if (yield* Deferred.isDone(rejection)) {
            progress?.skip(pack.length * asking.length)
            continue
          }
          yield* checkPack({
            segments: Array.map(pack, (entry) => entry.segment),
            traits: Array.map(asking, (entry) => entry.prepared)
          }).pipe(
            // Each request is saved as it returns, so a stopped pack asks again only for what is still missing.
            Stream.runForEach((assessed) =>
              AssessmentStore.record(
                target,
                Array.map(asking, ({ item }) => {
                  const { resolved } = item.trait
                  return {
                    resolved,
                    segments: Array.flatMap(assessed, ({ segment, trait, result }) => {
                      if (trait !== resolved.pin.path) {
                        return []
                      }
                      item.results[start + segment] = result
                      return Result.isSuccess(result) ? [result.success] : []
                    }),
                    complete: Array.every(item.results, (result) => result !== undefined && Result.isSuccess(result))
                  }
                })
              )
            ),
            Effect.catchTags({ ProviderError: (error) => Deferred.fail(rejection, error) })
          )
        }
        for (const {
          item: {
            trait: { resolved },
            results
          }
        } of ready) {
          const outcome = TraitResult.fromSegmentResults(
            Array.map(results, (result) => result ?? SegmentResult.unavailable)
          )
          traitResults[resolved.pin.path] = outcome
          if (outcome._tag === "Assessed") {
            completedFromPending++
          }
        }
      } else {
        for (const { resolved } of pending) {
          traitResults[resolved.pin.path] = excludedByContent
        }
      }
      return [
        path,
        FileResult.make({ read: FileRead.cases.Read.make({ digest: file.digest }), traits: traitResults })
      ] as const
    })
    return { count: Array.reduce(work, 0, (total, item) => total + item.count), run }
  })
  const options = { concurrency }
  // Only an interactive pass needs the full denominator before dispatching the first pack.
  const plans = progress === undefined ? undefined : yield* Effect.forEach(paths, plan, options)
  if (plans !== undefined) {
    progress?.planned(Array.reduce(plans, 0, (total, item) => total + item.count))
  }
  const entries =
    plans === undefined
      ? yield* Effect.forEach(paths, (path) => plan(path).pipe(Effect.flatMap((task) => task.run)), options)
      : yield* Effect.forEach(plans, (plan) => plan.run, options)
  yield* Effect.annotateCurrentSpan({
    [TelemetryConstants.TraitsAssessmentsCached]: cachedAssessments,
    [TelemetryConstants.TraitsAssessmentsCompleted]: cachedAssessments + completedFromPending,
    [TelemetryConstants.TraitsAssessmentsIncomplete]: pendingAssessments - completedFromPending
  })
  if (yield* Deferred.isDone(rejection)) {
    return yield* Deferred.await(rejection)
  }
  return {
    context: { model, threshold, traits: defined },
    files: Record.fromEntries(entries),
    ...(counts.unanswered > 0 && {
      incompleteComparisons: { unanswered: counts.unanswered }
    }),
    ...(Array.isArrayNonEmpty(contradictions) && { contradictions })
  } satisfies CheckResult
}).pipe(Effect.withSpan("Check.check"))
