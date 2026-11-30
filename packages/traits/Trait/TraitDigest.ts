import { Effect, Schema as S } from "effect"
import { Digest } from "effect/crypto"

import { isSha256HexPattern } from "../util/checks/isSha256HexPattern.ts"
import { Trait } from "./Trait.ts"

export type TraitDigest = typeof TraitDigest.Type
export const TraitDigest = S.String.check(isSha256HexPattern).pipe(S.brand("traits/TraitDigest")).annotate({
  description:
    "A digest of a trait's content, by which what refers to a trait as it stood, such as an eval's result, says exactly which. Traits with the same content have the same digest, in any commit and under any history."
})

const encode = S.Uint8Array.pipe(S.decodeTo(S.fromJsonString(Trait)), S.encodeEffect)

export const digest = Effect.fnUntraced(function* (trait: Trait) {
  const digest = yield* Digest.Digest
  const text = yield* encode(trait)
  const hex = yield* digest.digestHex(Digest.sha256, text)
  return yield* TraitDigest.makeEffect(hex)
})
