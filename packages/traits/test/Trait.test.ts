import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"

describe("trait frontmatter", () => {
  it("accepts an optional nonblank prelude string and rejects lists", () => {
    const valid = S.is(Trait.TraitFrontmatter)
    const trait = { name: "example", purpose: "Example" }
    assert.isTrue(valid(trait))
    assert.isTrue(valid({ ...trait, prelude: "Find imports.\nList callers." }))
    assert.isFalse(valid({ ...trait, prelude: "  " }))
    assert.isFalse(valid({ ...trait, prelude: ["Find imports."] }))
  })
})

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
