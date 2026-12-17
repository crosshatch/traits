import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path, Stream } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Trait from "../Trait/index.ts"

const write = Effect.fnUntraced(function* (root: string, file: string, content: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true })
  yield* fs.writeFileString(path.join(root, file), content)
})

const collect = (root: string) =>
  Effect.gen(function* () {
    const resolver = yield* Trait.TraitResolver
    return yield* Stream.runCollect(resolver.traits)
  }).pipe(Effect.provide(Trait.layerFromFs), Effect.provideService(GitRoot, { root, main: undefined }))

const trait = (name: string, body = "") => `---\nname: ${name}\npurpose: Example\n---\n${body}`

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("TraitResolver.layerFromFs", (it) => {
  it.effect("decodes the files of traits directories and *.trait.md files, wherever they are", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      yield* write(root, "traits/a.md", trait("a", "\nBody text.\n"))
      yield* write(root, ".agents/traits/b.md", trait("b"))
      yield* write(root, "packages/core/team-traits/c.md", trait("c"))
      yield* write(root, "packages/core/src/d.trait.md", trait("d"))
      yield* write(root, "traits/nested/skipped.md", "Not a trait.")
      yield* write(root, "docs/skipped.md", "Not a trait.")
      yield* write(root, "node_modules/dep/traits/skipped.md", "Not a trait.")
      const resolved = yield* collect(root)
      assert.deepEqual(
        Array.map(resolved, ({ trait }) => trait.name),
        Array.map(["b", "d", "c", "a"], (name) => Trait.TraitName.make(name))
      )
      const b = resolved.at(0)
      const a = resolved.at(-1)
      assert.strictEqual(a?.trait.body, "Body text.")
      assert.deepEqual(a, a && (yield* Trait.resolve(a.trait)))
      assert.isFalse(b && "body" in b.trait)
    })
  )

  it.effect("fails with the path of a file that does not decode", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      yield* write(root, "traits/a.md", trait("a"))
      yield* write(root, "traits/b.md", "No frontmatter.")
      const error = yield* Effect.flip(collect(root))
      assert.strictEqual(error._tag, "TraitResolutionError")
      assert.strictEqual(error.path, "traits/b.md")
    })
  )
})
