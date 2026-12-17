import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Preflight from "../Preflight/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Mutex from "../util/Mutex.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Preflight", (it) => {
  it.effect("reports every reason the setup is unusable, and passes once each is corrected", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const config = path.join(root, "traits.json")
      const lock = path.join(root, "traits.lock")
      const run = Preflight.run({ config: "traits.json" }).pipe(
        Effect.provide(
          TraitsLock.layer.pipe(
            Layer.provide(Mutex.layer(root)),
            Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined }))
          )
        )
      )
      const failure = run.pipe(Effect.catchTag("PlatformError", Effect.die), Effect.flip)
      const tags = (error: Preflight.PreflightError) => Array.map(error.reasons, ({ _tag }) => _tag)

      yield* fs.writeFileString(lock, "<<<<<<< HEAD")
      const missing = yield* failure
      assert.deepEqual(tags(missing), ["ConfigMissing", "LockInvalid"])

      yield* fs.writeFileString(config, `{"models":{"decision":"unknown/model"}}`)
      const invalid = yield* failure
      assert.deepEqual(tags(invalid), ["ConfigInvalid", "LockInvalid"])
      assert.include(invalid.message, config)
      assert.include(invalid.message, `["models"]["decision"]`)
      assert.include(invalid.message, `"patternProperties"`)

      yield* fs.writeFileString(config, `{"$schema":"./traits.schema.json","models":{"decision":"openai/gpt"}}`)
      yield* fs.remove(lock)
      yield* run
    })
  )
})
