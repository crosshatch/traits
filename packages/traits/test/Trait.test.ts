import { assert, describe, it, layer } from "@effect/vitest"
import { Effect, pipe, Schema as S } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Digest from "../schema/Digest.ts"
import { GlobPattern } from "../schema/GlobPatterns.ts"
import { Reason } from "../schema/Reason.ts"
import { RegexPattern } from "../schema/RegexPatterns.ts"
import * as Trait from "../Trait/index.ts"

describe("trait variants", () => {
  it("projects only the trait fields each consumer needs", () => {
    const name = Trait.TraitName.make("example")
    const wording = { subject: "Callbacks", assertion: "Handle errors." }
    const criteria = { ...wording, purpose: Reason.make("Avoid silent failures.") }
    const frontmatter: Trait.TraitFrontmatter = {
      name,
      ...criteria,
      meta: true,
      path: [GlobPattern.make("*.ts")],
      content: [RegexPattern.make("callback")],
      prelude: "List callers."
    }
    const body = "Examples."
    const trait = Trait.Trait.make({ ...frontmatter, body })
    const draft = Trait.TraitDraft.make({ ...trait, directory: "traits/project" })
    assert.deepEqual(draft, { ...trait, directory: "traits/project" })
    assert.isFalse(S.is(Trait.TraitDraft)(trait))
    assert.deepEqual(Trait.TraitReplacement.make(trait), trait)
    assert.deepEqual(Trait.TraitReplacement.make(draft), draft)
    const reason = Reason.make("Clarify which callbacks apply.")
    const proposal = { ...draft, trait: "traits/example.md", reason }
    assert.isFalse(S.is(Trait.TraitRevision)(draft))
    assert.deepEqual(Trait.TraitDraft.make(proposal), draft)
    assert.deepEqual(Trait.Trait.make(proposal), trait)
    assert.deepEqual(Trait.TraitFrontmatter.make(proposal), frontmatter)
    assert.deepEqual(Trait.TraitGuidance.make(proposal), { ...criteria, body })
    assert.deepEqual(Trait.TraitCriteria.make(proposal), criteria)
    assert.deepEqual(Trait.TraitRevision.make(proposal), { trait: proposal.trait, ...wording, reason })
  })

  it("accepts only true or an omitted meta field", () => {
    const valid = S.is(Trait.TraitFrontmatter)
    const trait = { name: "example", purpose: "Example" }
    assert.isTrue(valid(trait))
    assert.isTrue(valid({ ...trait, meta: true }))
    assert.isFalse(valid({ ...trait, meta: false }))
    assert.isFalse(valid({ ...trait, meta: "true" }))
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
      const hash = yield* pipe(
        {
          purpose: Reason.make("keep  spaces"),
          name: Trait.TraitName.make("example"),
          path: [GlobPattern.make("b"), GlobPattern.make("a")]
        },
        Digest.fromJson(Trait.Trait)
      )
      assert.strictEqual(hash, "e49ef43695472d0df8d47d838e99494dc87c7546839004c9942e4521a5db92dc")
    })
  )
})
