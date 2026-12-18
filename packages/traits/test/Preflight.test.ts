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
import * as TempRepo from "./TempRepo.ts"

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
      })
    )

    it.effect("says how to carry over what an earlier release configured and wrote", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const root = yield* TempRepo.make({})
        const legacy = path.join(root, "traits.ts")
        const failure = Preflight.run.pipe(
          Effect.provide(
            TraitsState.layerFromFs.pipe(
              Layer.provide(Mutex.layer(root)),
              Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined }))
            )
          ),
          Effect.catchTag("PlatformError", Effect.die),
          Effect.flip,
          Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({})))
        )
        yield* fs.makeDirectory(path.join(root, ".agents/traits"), { recursive: true })
        yield* fs.writeFileString(legacy, "export default { layerDecisionModel, layerLanguageModel }")
        yield* fs.writeFileString(
          path.join(root, ".agents/traits/earlier.md"),
          "---\nname: earlier\nsubject: Things.\nrequirement: Do this.\npurpose: Example\n---\n"
        )
        yield* fs.writeFileString(
          path.join(root, ".agents/traits/current.md"),
          "---\nname: current\nassertion: Do this.\npurpose: Example\n---\n"
        )

        const earlier = yield* failure
        assert.deepEqual(
          Array.map(earlier.reasons, ({ _tag }) => _tag),
          ["ConfigLegacy", "TraitsLegacy"]
        )
        assert.include(earlier.message, legacy)
        assert.include(earlier.message, "- .agents/traits/earlier.md")
        assert.notInclude(earlier.message, "current.md")

        yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
        const configured = yield* failure
        assert.deepEqual(
          Array.map(configured.reasons, ({ _tag }) => _tag),
          ["CredentialsMissing", "TraitsLegacy"]
        )
      })
    )
  }
)
