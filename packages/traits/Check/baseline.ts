import { Array, Effect, Number } from "effect"

import { AssessmentStore } from "../Assessment/index.ts"
import * as Input from "../Input/index.ts"
import { FilePin } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as AssessableTrait from "./AssessableTrait.ts"

/** Passes every file a check would assess, as it stands, for every trait as it stands, and gives how many pairs of a file and a trait were not in the baseline already. */
export const baseline = Effect.gen(function* () {
  const config = yield* CurrentTraitsConfig
  const model = config.models.decision
  const traits = yield* Trait.traits
  const assessable = Array.getSomes(Array.map(traits, AssessableTrait.make))
  const paths = Array.isReadonlyArrayEmpty(assessable) ? [] : yield* Input.select
  const added = yield* Effect.forEach(
    paths,
    Effect.fnUntraced(function* (path) {
      const matched = Array.filter(assessable, ({ matchesPath }) => matchesPath(path))
      if (!Array.isArrayNonEmpty(matched)) {
        return 0
      }
      const input = yield* Input.read(path)
      const file = yield* FilePin.fromInput(input)
      return yield* AssessmentStore.baseline(
        { model, file },
        Array.flatMap(matched, ({ resolved, matchesContent }) => (matchesContent(input.content) ? [resolved] : []))
      )
    }),
    { concurrency: config.concurrency }
  )
  return Number.sumAll(added)
}).pipe(Effect.withSpan("Check.baseline"))
