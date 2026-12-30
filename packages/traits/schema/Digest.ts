import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import type * as PlatformError from "effect/PlatformError"
import * as S from "effect/Schema"

import * as JsonString from "../util/JsonString.ts"

/** The SHA-256 digest of a value's canonical JSON, as 64 lowercase hexadecimal characters. */
export type Digest = typeof Digest.Type
export const Digest = S.String.check(
  S.isPattern(/^[0-9a-f]{64}$/u, {
    message: "Expected a SHA-256 digest as 64 lowercase hexadecimal characters."
  })
)
  .pipe(S.brand("traits/schema/Digest"))
  .annotate({
    identifier: "Digest",
    description: "The SHA-256 digest of a value's canonical JSON, as 64 lowercase hexadecimal characters."
  })

type Hasher<A> = (value: A) => Effect.Effect<Digest, S.SchemaError | PlatformError.PlatformError, CryptoDigest.Digest>

const hashers = new WeakMap<S.Constraint, Hasher<S.Constraint["Type"]>>()

/** Hash schema-encoded JSON with sorted keys and two-space indentation. */
export const fromJson = <T extends S.Constraint & { readonly EncodingServices: never }>(schema: T): Hasher<T["Type"]> =>
  hashers.getOrInsertComputed(schema, () =>
    Effect.fn("Digest.fromJson")(function* (value: T["Type"]) {
      const crypto = yield* CryptoDigest.Digest
      const json = yield* pipe(value, JsonString.encode(schema))
      const hex = yield* crypto.digestHex(CryptoDigest.sha256, new TextEncoder().encode(json))
      return yield* pipe(hex, S.decodeEffect(Digest))
    })
  )
