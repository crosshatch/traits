import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { Claim, ComparisonStore } from "../Comparison/index.ts"
import { Reason, WorkspacePath } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import * as DigestPair from "../util/DigestPair.ts"

/** Two trait files that were found in tension and are to stay as they are. */
export type TensionDismissal = typeof TensionDismissal.Type
export const TensionDismissal = S.Struct({
  first: WorkspacePath.annotateKey({ description: "The path of one trait file." }),
  second: WorkspacePath.annotateKey({ description: "The path of the other." }),
  reason: Reason.annotateKey({ description: "Why both can stay as they are." })
}).annotate({
  identifier: "TensionDismissal",
  description: "A tension between two trait files that is no longer to be reported."
})

/**
 * Records that each pair of traits, as the two files now stand, can stay as it is, so a search for tensions stops
 * reporting it until either trait's claim changes. It marks the comparison already saved for the pair and does nothing
 * for a pair never compared. Traits with the same claim are never dismissed.
 */
export const dismiss = Effect.fn("Tension.dismiss")(function* (dismissals: ReadonlyArray<TensionDismissal>) {
  if (Array.isReadonlyArrayEmpty(dismissals)) {
    return
  }
  const { models } = yield* CurrentTraitsConfig
  const claim = (path: WorkspacePath) => Effect.flatMap(Trait.read(path), (trait) => Claim.fromTrait(trait.content))
  const reviews = yield* Effect.forEach(
    dismissals,
    Effect.fnUntraced(function* ({ first, second, reason }) {
      const [left, right] = yield* Effect.all([claim(first), claim(second)], { concurrency: "unbounded" })
      return left.digest === right.digest ? [] : [{ pair: DigestPair.make(left.digest, right.digest), reason }]
    }),
    { concurrency: 1 }
  )
  yield* ComparisonStore.dismiss(models.decision, Array.flatten(reviews))
})
