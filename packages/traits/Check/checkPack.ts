import { Array, Effect, Option, Ref, Stream } from "effect"

import type { DecisionModelError } from "../Decision/DecisionModelError.ts"
import { CheckProgress } from "./CheckProgress.ts"
import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as Conformance from "./Conformance/decideConformance.ts"
import { segmentResultFromOutcome } from "./Conformance/segmentResultFromOutcome.ts"

/** Emits every check exactly once, as requests return, then the checks a stopped pack left outstanding. */
export const checkPack = Effect.fn("Check.checkPack")(function* ({
  pack,
  rejection
}: {
  readonly pack: Conformance.Question
  readonly rejection: Ref.Ref<Option.Option<DecisionModelError>>
}) {
  const outstanding = Array.map(
    pack.segments,
    () => new Set(Array.map(pack.traits, ({ resolved }) => resolved.pin.path))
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
  return Conformance.decideConformance(pack).pipe(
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
