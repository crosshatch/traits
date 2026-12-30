import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Stream from "effect/Stream"

import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as Conformance from "./Conformance/decideConformance.ts"

/** Emits every check at most once, as requests return, then the checks a stopped pack left outstanding. Fails when the provider rejects the pack. */
export const checkPack = (pack: Conformance.Question) => {
  const outstanding = Array.map(
    pack.segments,
    () => new Set(Array.map(pack.traits, (trait) => trait.resolved.pin.path))
  )
  return Conformance.decideConformance(pack).pipe(
    Stream.mapEffect((answered) =>
      Effect.forEach(
        answered,
        Effect.fnUntraced(function* ({ segment, trait, outcome }) {
          const source = pack.segments[segment]
          const result =
            source === undefined ? SegmentResult.invalid : yield* SegmentResult.fromOutcome(source, outcome)
          outstanding[segment]?.delete(trait)
          return { segment, trait, result }
        }),
        { concurrency: 1 }
      )
    ),
    Stream.concat(
      Stream.sync(() =>
        Array.flatMap(outstanding, (traits, segment) =>
          Array.map(Array.fromIterable(traits), (trait) => ({ segment, trait, result: SegmentResult.invalid }))
        )
      )
    ),
    Stream.filter(Array.isReadonlyArrayNonEmpty),
    Stream.withSpan("Check.checkPack")
  )
}
