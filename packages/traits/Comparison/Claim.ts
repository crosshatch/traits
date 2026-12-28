import { Effect, pipe, Schema as S } from "effect"

import { Digest } from "../schema/index.ts"
import { type Trait, TraitClaim } from "../Trait/index.ts"
import { relationCriteria } from "./Relation.ts"

// A comparison made with different criteria must not answer the new question.
const digest = Digest.fromJson(S.Struct({ claim: TraitClaim, criteria: S.Record(S.String, S.String) }))

/** What a trait is compared by, and the digest that says which version of it that is. */
export const fromTrait = Effect.fnUntraced(function* (trait: Trait) {
  const claim = yield* pipe(trait, S.decodeEffect(TraitClaim))
  return { claim, digest: yield* digest({ claim, criteria: relationCriteria }) }
})
