import { assert, layer } from "@effect/vitest"
import { Effect } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Trait from "../Trait.ts"
import * as Digest from "../util/Digest.ts"

layer(CryptoDigest.layerWebCrypto)("Digest.digest", (it) => {
  it.effect("hashes key-sorted JSON with two-space indentation while preserving array order and text whitespace", () =>
    Effect.gen(function* () {
      const hash = yield* Digest.digest(Trait.Trait)({
        purpose: "keep  spaces",
        name: Trait.TraitName.make("example"),
        parents: [Trait.TraitName.make("b"), Trait.TraitName.make("a")]
      })
      assert.strictEqual(hash, "b594d58233692684315de43ba77591ca2949cb414c7d04dcae290ae9f271ca84")
    })
  )
})
