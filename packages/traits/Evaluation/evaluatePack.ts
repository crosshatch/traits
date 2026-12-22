import { Array, Effect, Option, Ref, Stream } from "effect"

import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import * as SegmentResult from "../EvaluationResult/SegmentResult.ts"
import { CheckProgress } from "./CheckProgress.ts"
import * as Compliance from "./Compliance/decideCompliance.ts"
import { segmentResultFromOutcome } from "./Compliance/segmentResultFromOutcome.ts"

/**
 * Emits each request's results as it returns, each placed by its segment's position in the pack and its trait. Every
 * check is emitted exactly once: when the pack stops early, the checks still outstanding are emitted last with the
 * reason. A provider rejection stops further requests across files.
 */
export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* ({
  pack,
  rejection
}: {
  readonly pack: Compliance.Question
  readonly rejection: Ref.Ref<Option.Option<DecisionModelError>>
}) {
  const outstanding = Array.map(
    pack.segments,
    () => new Set(Array.map(pack.traits, ({ resolved }) => resolved.file.path))
  )
  const rest = (result: SegmentResult.SegmentResult) =>
    Stream.sync(() =>
      Array.flatMap(outstanding, (traits, segment) =>
        Array.map(Array.fromIterable(traits), (trait) => ({ segment, trait, result }))
      )
    )
  const prior = yield* Ref.get(rejection)
  if (Option.isSome(prior)) {
    const progress = yield* CheckProgress
    progress?.skip(pack.segments.length * pack.traits.length)
    return rest(SegmentResult.unavailable)
  }
  return Compliance.decideCompliance(pack).pipe(
    Stream.mapEffect((answered) =>
      Effect.forEach(
        answered,
        Effect.fnUntraced(function* ({ segment, trait, outcome }) {
          const source = pack.segments[segment]
          const result = source === undefined ? SegmentResult.invalid : yield* segmentResultFromOutcome(source, outcome)
          outstanding[segment]?.delete(trait)
          return { segment, trait, result }
        }),
        { concurrency: 1 }
      )
    ),
    Stream.concat(rest(SegmentResult.invalid)),
    Stream.catchTags({
      AllowanceError: (error) =>
        error.reason._tag === "Exhausted" ? rest(SegmentResult.allowanceExhausted) : Stream.fail(error),
      DecisionModelError: (error) =>
        rejection.pipe(Ref.set(Option.some(error)), Effect.as(rest(SegmentResult.unavailable)), Stream.unwrap)
    }),
    Stream.filter(Array.isReadonlyArrayNonEmpty)
  )
}, Stream.unwrap)
