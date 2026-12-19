import { NodeHttpClient, NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { ConfigProvider, Effect, FileSystem, Layer, Path } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as Preflight from "../Preflight/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

layer(Layer.merge(NodeServices.layer, NodeHttpClient.layerUndici))("Preflight", (it) => {
  it.effect("checks the configuration and credentials before providing the model", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const config = path.join(root, "traits.json")
      const setup = Layer.succeed(GitRoot, { root, main: undefined })
      const run = Preflight.run.pipe(Effect.provide(setup))
      const environment = (variables: Record<string, string>) =>
        Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(variables)))
      const failure = run.pipe(Effect.catchTag("PlatformError", Effect.die), Effect.flip, environment({}))

      const missing = yield* failure
      assert.strictEqual(missing.reason._tag, "ConfigMissing")
      assert.include(missing.message, "docs/SETUP.md")

      yield* fs.writeFileString(config, `{"models":{"decision":"unknown/model"}}`)
      const invalid = yield* failure
      assert.strictEqual(invalid.reason._tag, "ConfigInvalid")
      assert.include(invalid.message, config)
      assert.include(invalid.message, `["models"]["decision"]`)

      yield* fs.writeFileString(config, `{"$schema":"./traits.schema.json","models":{"decision":"openai/gpt"}}`)
      const unauthenticated = yield* failure
      assert.strictEqual(unauthenticated.reason._tag, "CredentialsMissing")
      assert.include(unauthenticated.message, "OPENAI_API_KEY")

      const checked = yield* Effect.service(TraitsConfig.CurrentTraitsConfig).pipe(
        Effect.provide(Preflight.layer.pipe(Layer.provide(setup))),
        environment({ OPENAI_API_KEY: "key" })
      )
      assert.deepEqual(checked.models.decision, { provider: "openai", model: "gpt" })
    })
  )
})
