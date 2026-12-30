import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import { Digest } from "../schema/index.ts"
import { type Trait, TraitClaim } from "../Trait/index.ts"
import { relationCriteria } from "./Relation.ts"

/** What a trait is compared by, and the digest that says which version of it that is. */
export interface Claim {
  readonly claim: TraitClaim
  readonly digest: Digest.Digest
}

export const fromTrait = Effect.fnUntraced(function* (trait: Trait) {
  const claim = yield* pipe(trait, S.decodeEffect(TraitClaim))
  // A comparison made with different criteria must not answer the new question.
  return yield* pipe(
    { claim, criteria: relationCriteria },
    Digest.fromJson(S.Struct({ claim: TraitClaim, criteria: S.Record(S.String, S.String) })),
    Effect.map((digest) => ({ claim, digest }) satisfies Claim)
  )
})
