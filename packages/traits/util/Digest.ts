import { Effect, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as JsonString from "./JsonString.ts"

export type Digest = typeof Digest.Type
export const Digest = S.String.check(
  S.isPattern(/^[0-9a-f]{64}$/u, {
    message: "Expected a SHA-256 digest as 64 lowercase hexadecimal characters."
  })
)
  .pipe(S.brand("traits/util/Digest"))
  .annotate({
    description: "The SHA-256 digest of a value's canonical JSON, as 64 lowercase hexadecimal characters."
  })

export const digest = <T extends S.Constraint & { readonly EncodingServices: never }>(schema: T) => {
  const encode = JsonString.encode(schema)
  return Effect.fn("Digest.digest")(function* (value: T["Type"]) {
    const crypto = yield* CryptoDigest.Digest
    const json = yield* encode(value)
    const hex = yield* crypto.digestHex(CryptoDigest.sha256, new TextEncoder().encode(json))
    return Digest.make(hex)
  })
}
