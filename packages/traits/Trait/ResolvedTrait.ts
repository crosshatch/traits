import { Effect, pipe, Schema as S } from "effect"

import * as Digest from "../util/Digest.ts"
import { Trait } from "./Trait.ts"

export type ResolvedTrait = typeof ResolvedTrait.Type
export const ResolvedTrait = S.Struct({
  /** Digest of the trait as resolved, compared against the digest recorded in the state. */
  digest: Digest.Digest,
  trait: Trait
})

/** Digest the canonical decoded trait so frontmatter formatting alone does not invalidate results. */
export const make = Effect.fn("ResolvedTrait.make")(function* (trait: Trait) {
  const digest = yield* pipe(trait, Digest.digest(Trait))
  return yield* ResolvedTrait.makeEffect({ digest, trait })
})
