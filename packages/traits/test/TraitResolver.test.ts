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
  it.effect("decodes only .trait files at any depth", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\n",
        "traits/a.trait": trait("a", "\nBody text.\n"),
        ".agents/traits/b.trait": trait("b"),
        "packages/core/team-traits/c.trait": trait("c"),
        "packages/core/src/d.trait": trait("d"),
        "traits/std/nested/e.trait": trait("e"),
        "traits/project/f.trait": trait("f"),
        "packages/traits/docs/skipped.md": "Not a trait.",
        "root.trait": trait("root"),
        "traits/old.md": trait("old"),
        "docs/skipped.md": "Not a trait.",
        "node_modules/dep/traits/skipped.trait": "Not a trait."
      })
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, (trait) => trait.content.name),
        Array.map(["b", "d", "c", "root", "a", "f", "e"], (name) => Trait.TraitName.make(name))
      )
      const b = resolved.at(0)
      const a = resolved.at(4)
      assert.strictEqual(a?.content.body, "Body text.")
      assert.strictEqual(a?.pin.path, "traits/a.trait")
      const reformatted = yield* Trait.resolve({ path: "traits/a.trait", content: trait("a", "Body text.") })
      assert.deepEqual(a?.content, reformatted.content)
      assert.deepEqual(a?.pin, reformatted.pin)
      assert.isFalse(b && "body" in b.content)
    })
  )

  it.effect("resolves both paths when names coincide", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/a.trait": trait("same"), "traits/b.trait": trait("same") })
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, (trait) => trait.pin.path),
        ["traits/a.trait", "traits/b.trait"]
      )
    })
  )

  it.effect("fails with the path of a file that does not decode", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "traits/a.trait": trait("a"), "traits/b.trait": "No frontmatter." })
      const error = yield* Effect.flip(collect(root))
      assert.strictEqual(error._tag, "TraitResolutionError")
      assert.strictEqual(error._tag === "TraitResolutionError" && error.path, "traits/b.trait")
    })
  )
})
