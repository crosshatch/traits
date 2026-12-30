import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Number from "effect/Number"

import { AssessmentStore } from "../Assessment/index.ts"
import * as Input from "../Input/index.ts"
import { FilePin, GlobPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as AssessableTrait from "./AssessableTrait.ts"

/** Passes every file a check would assess, as it stands, for every trait as it stands, and gives how many pairs of a file and a trait were not in the baseline already. */
export const baseline = Effect.gen(function* () {
  const { models, concurrency, oversized } = yield* CurrentTraitsConfig
  const { maxBytes } = yield* Input.InputPolicy
  const allowed = GlobPatterns.covering(oversized)
  const model = models.decision
  const traits = yield* Trait.traits
  const assessable = Array.getSomes(Array.map(traits, AssessableTrait.make))
  const paths = Array.isReadonlyArrayEmpty(assessable) ? [] : yield* Input.select
  return yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (path) {
      const matched = Array.filter(assessable, (trait) => trait.matchesPath(path))
      if (!Array.isArrayNonEmpty(matched)) {
        return 0
      }
      if (!allowed(path) && (yield* Input.size(path)) > maxBytes) {
        return 0
      }
      const input = yield* Input.read(path)
      const file = yield* FilePin.fromInput(input)
      return yield* AssessmentStore.baseline(
        { model, file },
        Array.flatMap(matched, (trait) => (trait.matchesContent(input.content) ? [trait.resolved] : []))
      )
    }),
    { concurrency }
  ).pipe(Effect.map(Number.sumAll))
}).pipe(Effect.withSpan("Check.baseline"))
