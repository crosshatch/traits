import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, Layer } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Trait from "../Trait/index.ts"
import * as ResolvedTrait from "../Trait/ResolvedTrait.ts"
import * as TempRepo from "./TempRepo.ts"

const collect = (root: string) =>
  Effect.gen(function* () {
    const resolver = yield* Trait.TraitResolver
    return yield* resolver.traits
  }).pipe(Effect.provide(Trait.layerFromFs.pipe(Layer.provide(TempRepo.layer(root)))))

const trait = (name: string, body = "") => `---\nname: ${name}\npurpose: Example\n---\n${body}`

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("TraitResolver.layerFromFs", (it) => {
  it.effect("decodes the files of traits directories and *.trait.md files, wherever they are", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\n",
        "traits/a.md": trait("a", "\nBody text.\n"),
        ".agents/traits/b.md": trait("b"),
        "packages/core/team-traits/c.md": trait("c"),
        "packages/core/src/d.trait.md": trait("d"),
        "traits/nested/skipped.md": "Not a trait.",
        "docs/skipped.md": "Not a trait.",
        "node_modules/dep/traits/skipped.md": "Not a trait."
      })
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, ({ trait }) => trait.name),
        Array.map(["b", "d", "c", "a"], (name) => Trait.TraitName.make(name))
      )
      const b = resolved.at(0)
      const a = resolved.at(-1)
      assert.strictEqual(a?.trait.body, "Body text.")
      assert.strictEqual(a?.file.path, "traits/a.md")
      const reformatted = yield* ResolvedTrait.make({ path: "traits/a.md", content: trait("a", "Body text.") })
      assert.deepEqual(a?.trait, reformatted.trait)
      assert.notStrictEqual(a?.file.digest, reformatted.file.digest)
      assert.isFalse(b && "body" in b.trait)
    })
  )

  it.effect("fails with the path of a file that does not decode", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/a.md": trait("a"), "traits/b.md": "No frontmatter." })
      const error = yield* Effect.flip(collect(root))
      assert.strictEqual(error._tag, "TraitResolutionError")
      assert.strictEqual(error._tag === "TraitResolutionError" && error.path, "traits/b.md")
    })
  )
})
