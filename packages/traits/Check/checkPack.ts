import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import * as Stream from "effect/Stream"

import { applyDismissal } from "../Assessment/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as SegmentResult from "./CheckResult/SegmentResult.ts"
import * as Conformance from "./Conformance/decideConformance.ts"

/** Emits every check at most once, as requests return, then the checks a stopped pack left outstanding. Fails when the provider rejects the pack. */
export const checkPack = (pack: Conformance.Question) => {
  const outstanding = new Set(Array.map(pack.traits, (trait) => trait.pin.path))
  return Conformance.decideConformance(pack).pipe(
    Stream.mapEffect((answered) =>
      Effect.forEach(
        answered,
        Effect.fnUntraced(function* ({ trait, outcome }) {
          const result: SegmentResult.SegmentResult = yield* SegmentResult.fromOutcome(pack.segment, outcome)
          outstanding.delete(trait)
          const dismissed = pack.dismissals?.get(trait)
          if (dismissed !== undefined && Result.isSuccess(result)) {
            const { threshold } = yield* CurrentTraitsConfig
            return {
              trait,
              result: Result.succeed(applyDismissal({ threshold, segment: result.success, reason: dismissed }))
            }
          }
          return { trait, result }
        }),
        { concurrency: 1 }
      )
    ),
    Stream.concat(
      Stream.sync(() =>
        Array.map(Array.fromIterable(outstanding), (trait) => ({ trait, result: SegmentResult.invalid }))
      )
    ),
    Stream.filter(Array.isReadonlyArrayNonEmpty),
    Stream.withSpan("Check.checkPack")
  )
}
