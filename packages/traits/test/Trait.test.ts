import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { GlobPattern } from "../schema/GlobPatterns.ts"
import { Reason } from "../schema/Reason.ts"
import { RegexPattern } from "../schema/RegexPatterns.ts"
import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"

describe("trait variants", () => {
  it("projects only the trait fields each consumer needs", () => {
    const name = Trait.TraitName.make("example")
    const wording = { subject: "Callbacks", assertion: "Handle errors." }
    const criteria = { ...wording, purpose: Reason.make("Avoid silent failures.") }
    const frontmatter: Trait.TraitFrontmatter = {
      name,
      ...criteria,
      path: [GlobPattern.make("*.ts")],
      content: [RegexPattern.make("callback")],
      prelude: "List callers."
    }
    const body = "Examples."
    const trait = Trait.Trait.make({ ...frontmatter, body })
    assert.deepEqual(Trait.TraitFrontmatter.make(trait), frontmatter)
    assert.deepEqual(Trait.TraitGuidance.make(trait), { ...criteria, body })
    assert.deepEqual(Trait.TraitCriteria.make(trait), criteria)
    assert.deepEqual(Trait.TraitRevision.make(trait), { name, ...wording })
  })

  it("accepts an optional nonblank prelude string and rejects lists", () => {
    const valid = S.is(Trait.TraitFrontmatter)
    const trait = { name: "example", purpose: "Example" }
    assert.isTrue(valid(trait))
    assert.isTrue(valid({ ...trait, prelude: "Find imports.\nList callers." }))
    assert.isFalse(valid({ ...trait, prelude: "  " }))
    assert.isFalse(valid({ ...trait, prelude: ["Find imports."] }))
  })
})

layer(CryptoDigest.layerWebCrypto)("Digest.fromJson", (it) => {
  it.effect("hashes key-sorted JSON with two-space indentation while preserving array order and text whitespace", () =>
    Effect.gen(function* () {
      const hash = yield* Digest.fromJson(Trait.Trait)({
        purpose: Reason.make("keep  spaces"),
        name: Trait.TraitName.make("example"),
        path: [GlobPattern.make("b"), GlobPattern.make("a")]
      })
      assert.strictEqual(hash, "e49ef43695472d0df8d47d838e99494dc87c7546839004c9942e4521a5db92dc")
    })
  )
})
