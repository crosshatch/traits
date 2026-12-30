import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import * as Trait from "../Trait/index.ts"
import * as TempRepo from "./TempRepo.ts"

const collect = (root: string) => Trait.traits.pipe(Effect.provide(TempRepo.layer(root)))

const trait = (name: string, body = "") => `---\nname: ${name}\npurpose: Example\n---\n${body}`

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Trait.traits", (it) => {
  it.effect("decodes the files of traits directories, wherever they are", () =>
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
        Array.map(resolved, (trait) => trait.content.name),
        Array.map(["b", "c", "a"], (name) => Trait.TraitName.make(name))
      )
      const b = resolved.at(0)
      const a = resolved.at(2)
      assert.strictEqual(a?.content.body, "Body text.")
      assert.strictEqual(a?.pin.path, "traits/a.md")
      const reformatted = yield* Trait.resolve({ path: "traits/a.md", content: trait("a", "Body text.") })
      assert.deepEqual(a?.content, reformatted.content)
      assert.deepEqual(a?.pin, reformatted.pin)
      assert.isFalse(b && "body" in b.content)
    })
  )

  it.effect("resolves both paths when names coincide", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/a.md": trait("same"), "traits/b.md": trait("same") })
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, (trait) => trait.pin.path),
        ["traits/a.md", "traits/b.md"]
      )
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
