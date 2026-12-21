import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, Layer } from "effect"
import { CliError } from "effect/cli"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Trait from "../Trait/index.ts"
import * as TempRepo from "./TempRepo.ts"

const collect = Effect.fn("TraitResolverTest.collect")(
  function* (_root: string) {
    const resolver = yield* Trait.TraitResolver
    return yield* resolver.traits
  },
  (effect, root) => Effect.provide(effect, Trait.layerFromFs.pipe(Layer.provide(TempRepo.layer(root))))
)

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
        "traits/std/nested/e.md": trait("e"),
        "traits/project/f.md": trait("f"),
        "packages/traits/docs/skipped.md": "Not a trait.",
        "docs/skipped.md": "Not a trait.",
        "node_modules/dep/traits/skipped.md": "Not a trait."
      })
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, ({ content }) => content.name),
        Array.map(["b", "d", "c", "a", "f", "e"], (name) => Trait.TraitName.make(name))
      )
      const b = resolved.at(0)
      const a = resolved.at(3)
      assert.strictEqual(a?.content.body, "Body text.")
      assert.strictEqual(a?.file.path, "traits/a.md")
      const reformatted = yield* Trait.resolve({ path: "traits/a.md", content: trait("a", "Body text.") })
      assert.deepEqual(a?.content, reformatted.content)
      assert.notStrictEqual(a?.file.digest, reformatted.file.digest)
      assert.isFalse(b && "body" in b.content)
    })
  )

  it.effect("rejects duplicate names and identifies both files", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/a.md": trait("same"), "traits/b.md": trait("same") })
      const error = yield* Effect.flip(collect(root))
      if (error._tag !== "TraitResolutionError") return assert.fail(error.message)
      assert.strictEqual(error.path, "traits/b.md")
      assert.include(error[CliError.userMessage], "same")
      assert.include(error[CliError.userMessage], "traits/a.md")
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
