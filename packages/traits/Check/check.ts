import * as Array from "effect/Array"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Semaphore from "effect/Semaphore"
import * as Stream from "effect/Stream"

import { applyDismissal, AssessmentStore } from "../Assessment/index.ts"
import * as Input from "../Input/index.ts"
import type { ProviderError } from "../Provider/index.ts"
import { FilePin, GlobPatterns, type Reason, type ResolvedFile, type WorkspacePath } from "../schema/index.ts"
import { pinnedSegments } from "../Segmentation/pinnedSegments.ts"
import * as Segment from "../Segmentation/Segment.ts"
import { TelemetryConstants } from "../Telemetry/index.ts"
import { detect } from "../Tension/detect.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as AssessableTrait from "./AssessableTrait.ts"
import { checkPack } from "./checkPack.ts"
import { CheckProgress } from "./CheckProgress.ts"
import type { CheckResult } from "./CheckResult/CheckResult.ts"
import { FileRead, FileResult } from "./CheckResult/FileResult.ts"
import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as TraitResult from "./CheckResult/TraitResult.ts"
import * as CheckSelection from "./CheckSelection.ts"

type PendingSegment = SegmentResult.SegmentResult | "baselined" | undefined

/** A trait some segments of a file are still to be assessed against, with what is saved for each of the file's segments: a result, a baseline, or nothing yet. */
interface PendingResults {
  readonly resolved: ResolvedFile.ResolvedFile<Trait.Trait>
  readonly results: Array<PendingSegment>
  /** How many segments have nothing saved. */
  readonly count: number
}

export const check = Effect.gen(function* () {
  const { models, threshold, concurrency, oversized } = yield* CurrentTraitsConfig
  const { maxBytes } = yield* Input.InputPolicy
  const allowed = GlobPatterns.covering(oversized)
  const slots = yield* Semaphore.make(concurrency)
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
    const segments = Array.isArrayNonEmpty(applicable) ? yield* pinnedSegments(input, file).pipe(Stream.runCollect) : []
    const pinned = Array.map(segments, (entry, index) => ({
      ...entry,
      index,
      dismissals: new Map<WorkspacePath, Reason>()
    }))
    // Identical text in this file needs one decision, reported at each occurrence.
    const groups = Record.values(Array.groupBy(pinned, (entry) => entry.pin.digest))
    const saved = yield* AssessmentStore.lookup({
      model,
      segments: Array.map(groups, ([entry]) => entry.pin),
      criteria: Array.map(applicable, (resolved) => resolved.pin.digest)
    })
    const work: Array<PendingResults> = []
    for (const resolved of applicable) {
      const results = Array.map(pinned, (entry): PendingSegment => {
        const found = saved(entry.pin, resolved.pin.digest)
        if (found?.override?._tag === "Baseline") {
          return "baselined"
        }
        const reason = found?.override?.reason
        if (found?.scores === undefined) {
          if (reason !== undefined) {
            entry.dismissals.set(resolved.pin.path, reason)
          }
          return undefined
        }
        const location = Segment.location(entry.segment)
        const segment = { ...(location && { location }), scores: found.scores }
        return Result.succeed(reason === undefined ? segment : applyDismissal({ threshold, segment, reason }))
      })
      const count = Array.filter(groups, ([entry]) => results[entry.index] === undefined).length
      if (Array.isReadonlyArrayEmpty(results)) {
        traitResults[resolved.pin.path] = excludedByContent
      } else if (count > 0) {
        work.push({ resolved, results, count })
      } else {
        const assessed = pipe(
          results,
          Array.flatMap((result) => (result === undefined || result === "baselined" ? [] : [result])),
          Array.getSuccesses
        )
        if (Array.isArrayNonEmpty(assessed)) {
          cachedAssessments++
          traitResults[resolved.pin.path] = TraitResult.TraitResult.cases.Assessed.make({
            assessment: { segments: assessed }
          })
        } else {
          traitResults[resolved.pin.path] = excludedByBaseline
        }
      }
    }
    const run = Effect.gen(function* () {
      pendingAssessments += work.length
      yield* Effect.forEach(
        Array.isReadonlyArrayEmpty(work) ? [] : groups,
        Effect.fnUntraced(function* ([{ segment, pin, index, dismissals }, ...duplicates]) {
          const asking = Array.filter(work, (item) => item.results[index] === undefined)
          if (!Array.isArrayNonEmpty(asking)) {
            return
          }
          if (yield* Deferred.isDone(rejection)) {
            progress?.skip(asking.length)
            return
          }
          const byTrait = new Map(Array.map(asking, (item) => [item.resolved.pin.path, item] as const))
          yield* checkPack({
            segment,
            dismissals,
            traits: Array.map(asking, (item) => item.resolved)
          }).pipe(
            // Persist each completed batch even if a later request is interrupted.
            Stream.runForEach((assessed) =>
              AssessmentStore.record(
                model,
                Array.flatMap(assessed, ({ trait, result }) => {
                  const item = byTrait.get(trait)
                  if (item === undefined) {
                    return []
                  }
                  item.results[index] = result
                  for (const duplicate of duplicates) {
                    const location = Segment.location(duplicate.segment)
                    item.results[duplicate.index] = Result.map(result, ({ scores, dismissed }) => ({
                      scores,
                      ...(dismissed && { dismissed }),
                      ...(location && { location })
                    }))
                  }
                  return Result.isSuccess(result)
                    ? [{ segment: pin, criteria: item.resolved.pin.digest, scores: result.success.scores }]
                    : []
                })
              )
            ),
            Effect.catchTags({ ProviderError: (error) => Deferred.fail(rejection, error) })
          )
        }, slots.withPermits(1)),
        { concurrency, discard: true }
      )
      for (const { resolved, results } of work) {
        const outcome = pipe(
          results,
          Array.flatMap((result) => (result === "baselined" ? [] : [result ?? SegmentResult.unavailable])),
          TraitResult.fromSegmentResults
        )
        traitResults[resolved.pin.path] = outcome
        if (outcome._tag === "Assessed") {
          completedFromPending++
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
