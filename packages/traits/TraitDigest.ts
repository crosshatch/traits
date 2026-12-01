import { Effect, Schema as S } from "effect"
import { Digest } from "effect/crypto"

import * as Trait from "./Trait/Trait.ts"
import { isSha256HexPattern } from "./util/checks/isSha256HexPattern.ts"

export type TraitDigest = typeof TraitDigest.Type
export const TraitDigest = S.String.check(isSha256HexPattern).pipe(S.brand("traits/TraitDigest")).annotate({
  description:
    "A digest of a trait's content, by which what refers to a trait as it stood, such as an eval's result, says exactly which. Traits with the same content have the same digest, in any commit and under any history. It is taken over the trait's fields in name order with the fields it leaves out left out, so it does not depend on the order they are written or declared in, and a trait keeps its digest when a field it does not use is added to the format."
})

export const digest = Effect.fnUntraced(function* (trait: Trait.Trait) {
  const digest = yield* Digest.Digest
  const encoded = yield* Trait.encodeBytes(trait)
  const hex = yield* digest.digestHex(Digest.sha256, encoded)
  return yield* TraitDigest.makeEffect(hex)
})
