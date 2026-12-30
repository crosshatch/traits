import { assert, describe, it, layer } from "@effect/vitest"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import { Digest, GlobPatterns, Reason, RegexPatterns } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"

describe("trait variants", () => {
  it("projects only the trait fields each consumer needs", () => {
    const name = Trait.TraitName.make("example")
    const wording = { subject: "Callbacks", assertion: "Handle errors." }
    const criteria = { ...wording, purpose: Reason.make("Avoid silent failures.") }
    const frontmatter: Trait.TraitFrontmatter = {
      name,
      ...criteria,
      path: [GlobPatterns.GlobPattern.make("*.ts")],
      content: [RegexPatterns.RegexPattern.make("callback")],
      prelude: "List callers."
    }
    const body = "Examples."
    const trait = Trait.Trait.make({ ...frontmatter, body })
    const reason = Reason.make("Clarify which callbacks apply.")
    const proposal = { ...trait, trait: "traits/example.md", reason }
    assert.deepEqual(Trait.Trait.make(proposal), trait)
    assert.deepEqual(Trait.TraitFrontmatter.make(proposal), frontmatter)
    assert.deepEqual(Trait.TraitGuidance.make(proposal), { ...criteria, body })
    assert.deepEqual(Trait.TraitCriteria.make(proposal), { ...criteria, body })
    assert.deepEqual(Trait.TraitRevision.make(proposal), { trait: proposal.trait, ...wording, reason })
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

layer(CryptoDigest.layerWebCrypto)("Trait.pin", (it) => {
  it.effect("pins a trait by its path and criteria, and by nothing else", () =>
    Effect.gen(function* () {
      const content = Trait.Trait.make({
        name: Trait.TraitName.make("example"),
        assertion: "Handle errors.",
        purpose: Reason.make("Avoid silent failures.")
      })
      const digest = (path: string, trait: Trait.Trait) =>
        Trait.pin({ path, content: trait }).pipe(Effect.map((resolved) => resolved.pin.digest))
      const [placed, filtered, moved, renamed] = yield* Effect.all(
        [
          digest("traits/example.md", content),
          digest("traits/example.md", { ...content, path: [GlobPatterns.GlobPattern.make("*.ts")] }),
          digest("other.traits/example.md", content),
          digest("traits/renamed.md", content)
        ],
        { concurrency: "unbounded" }
      )
      assert.strictEqual(filtered, placed)
      assert.notStrictEqual(moved, placed)
      assert.notStrictEqual(renamed, placed)
    })
  )
})

layer(CryptoDigest.layerWebCrypto)("Digest.fromJson", (it) => {
  it.effect("hashes key-sorted JSON with two-space indentation while preserving array order and text whitespace", () =>
    Effect.gen(function* () {
      const hash = yield* pipe(
        {
          purpose: Reason.make("keep  spaces"),
          name: Trait.TraitName.make("example"),
          path: [GlobPatterns.GlobPattern.make("b"), GlobPatterns.GlobPattern.make("a")]
        },
        Digest.fromJson(Trait.Trait)
      )
      assert.strictEqual(hash, "e49ef43695472d0df8d47d838e99494dc87c7546839004c9942e4521a5db92dc")
    })
  )
})
