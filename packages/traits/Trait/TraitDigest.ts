import { Effect, Schema as S } from "effect"
import { Digest } from "effect/crypto"

import * as Trait from "./Trait.ts"

export type TraitDigest = typeof TraitDigest.Type
export const TraitDigest = S.String.check(
  S.isPattern(/^[0-9a-f]{64}$/u, {
    message: "Expected a SHA-256 digest as 64 lowercase hexadecimal characters."
  })
).pipe(S.brand("traits/Trait/TraitDigest"))

export const digest = Effect.fnUntraced(function* (trait: Trait.Trait) {
  const crypto = yield* Digest.Digest
  const encoded = yield* Trait.encodeBytes(trait)
  const hex = yield* crypto.digestHex(Digest.sha256, encoded)
  return TraitDigest.make(hex)
})
