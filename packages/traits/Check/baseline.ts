import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Number from "effect/Number"
import * as Stream from "effect/Stream"

import { AssessmentStore } from "../Assessment/index.ts"
import * as Database from "../Database/index.ts"
import * as Input from "../Input/index.ts"
import { FilePin, GlobPatterns } from "../schema/index.ts"
import { pinnedSegments } from "../Segmentation/pinnedSegments.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as AssessableTrait from "./AssessableTrait.ts"

/** Passes every segment of every file a check would assess, as it stands, for every trait as it stands, and gives how many pairs of a file and a trait had a segment that was not in the baseline already. */
export const baseline = Effect.gen(function* () {
  const { concurrency, oversized } = yield* CurrentTraitsConfig
  const { maxBytes } = yield* Input.InputPolicy
  const allowed = GlobPatterns.covering(oversized)
  const traits = yield* Trait.traits
  const assessable = Array.getSomes(Array.map(traits, AssessableTrait.make))
  const paths = Array.isReadonlyArrayEmpty(assessable) ? [] : yield* Input.select
  const planned = yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (path) {
      const matched = Array.filter(assessable, (trait) => trait.matchesPath(path))
      if (!Array.isArrayNonEmpty(matched)) {
        return undefined
      }
      if (!allowed(path) && (yield* Input.size(path)) > maxBytes) {
        return undefined
      }
      const input = yield* Input.read(path)
      const traits = Array.flatMap(matched, (trait) =>
        trait.matchesContent(input.content) ? [trait.resolved.pin.digest] : []
      )
      if (!Array.isArrayNonEmpty(traits)) {
        return undefined
      }
      const file = yield* FilePin.fromInput(input)
      const segments = yield* pinnedSegments(input, { file, readOnly: false }).pipe(
        Stream.map((entry) => entry.pin),
        Stream.runCollect
      )
      return { segments, traits }
    }),
    { concurrency }
  )
  return yield* Effect.forEach(
    Array.flatMap(planned, Array.fromNullishOr),
    (entry) => AssessmentStore.baseline(entry.segments, entry.traits),
    { concurrency: 1 }
  ).pipe(Effect.map(Number.sumAll), Database.transaction)
}).pipe(Effect.withSpan("Check.baseline"))
