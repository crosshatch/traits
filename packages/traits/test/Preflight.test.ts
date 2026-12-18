import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, ConfigProvider, Effect, FileSystem, Layer, Path } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as Preflight from "../Preflight/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as Mutex from "../util/Mutex.ts"
import * as Registry from "./Registry.ts"

layer(Layer.mergeAll(NodeServices.layer, Registry.layerLatest(PackageJson.version), CryptoDigest.layerWebCrypto))(
  "Preflight",
  (it) => {
    it.effect("reports every reason the setup is unusable, and passes once each is corrected", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const root = yield* fs.makeTempDirectoryScoped()
        const config = path.join(root, "traits.json")
        const state = path.join(root, "traits.state")
        const setup = TraitsState.layerFromFs.pipe(
          Layer.provide(Mutex.layer(root)),
          Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined }))
        )
        const run = Preflight.run.pipe(Effect.provide(setup))
        const environment = (variables: Record<string, string>) =>
          Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(variables)))
        const failure = run.pipe(Effect.catchTag("PlatformError", Effect.die), Effect.flip, environment({}))
        const tags = (error: Preflight.PreflightError) => Array.map(error.reasons, ({ _tag }) => _tag)

        yield* fs.writeFileString(state, "<<<<<<< HEAD")
        const missing = yield* failure
        assert.deepEqual(tags(missing), ["ConfigMissing", "StateInvalid"])

        yield* fs.writeFileString(config, `{"models":{"decision":"unknown/model"}}`)
        const invalid = yield* failure
        assert.deepEqual(tags(invalid), ["ConfigInvalid", "StateInvalid"])
        assert.include(invalid.message, config)
        assert.include(invalid.message, `["models"]["decision"]`)
        assert.include(invalid.message, `"patternProperties"`)

        yield* fs.writeFileString(config, `{"$schema":"./traits.schema.json","models":{"decision":"openai/gpt"}}`)
        yield* fs.remove(state)
        const unauthenticated = yield* failure
        assert.deepEqual(tags(unauthenticated), ["CredentialsMissing"])
        assert.include(unauthenticated.message, "OPENAI_API_KEY")

        const checked = yield* Effect.service(TraitsConfig.CurrentTraitsConfig).pipe(
          Effect.provide(Preflight.layer),
          Effect.provide(setup),
          environment({ OPENAI_API_KEY: "key" })
        )
        assert.deepEqual(checked.models.decision, { provider: "openai", model: "gpt" })

        const outdated = yield* failure.pipe(Effect.provide(Registry.layerLatest("999.0.0")))
        assert.deepEqual(tags(outdated), ["CredentialsMissing", "Outdated"])
        assert.include(outdated.message, `Update the traits package to 999.0.0`)
      })
    )
  }
)
