import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, ConfigProvider, Effect, FileSystem, Layer, Path, Schema as S, Stream } from "effect"
import { McpProtocol, McpTest } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import { GitRoot } from "../Git/GitRoot.ts"
import { Input, InputResolver } from "../Input/index.ts"
import * as Mcp from "../Mcp/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as Trait from "../Trait/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as Mutex from "../util/Mutex.ts"
import * as Registry from "./Registry.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Mcp", (it) => {
  it.effect("lists evaluate, reports what needs attention, and returns setup failures as tool errors", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const trait = yield* S.decodeEffect(Trait.Trait)({
        name: "example",
        purpose: "Explain why.",
        assertion: "Check this."
      }).pipe(Effect.flatMap(Trait.resolve))
      const input = yield* S.decodeEffect(Input)({ path: "a.ts", content: "export {}" })
      const services = yield* Layer.build(
        Layer.mergeAll(
          Layer.succeed(Trait.TraitResolver, { traits: Stream.make(trait) }),
          Layer.succeed(InputResolver, { inputs: Stream.make(input) }),
          Layer.succeed(Mcp.BudgetInit.BudgetInit, Effect.succeed(1)),
          Registry.layerLatest(PackageJson.version),
          ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })),
          TraitsLock.layerFromFs.pipe(Layer.provide(Mutex.layer(root)))
        ).pipe(Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined })))
      )
      const client = yield* McpTest.makeClient(Mcp.registrations, {
        protocols: [McpProtocol.v2025_11_25]
      }).pipe(Effect.provide(services))

      const broken = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.include(broken, "Traits cannot run until its setup is fixed.")
      assert.include(broken, path.join(root, "traits.json"))

      const { tools } = yield* client.listTools()
      assert.deepEqual(
        Array.map(tools, ({ name }) => name),
        ["evaluate"]
      )

      const unconfigured = yield* client.callTool({ name: "evaluate", arguments: {} })
      assert.isTrue(unconfigured.isError)
      const [message] = unconfigured.content
      assert.include(message?.type === "text" ? message.text : "", path.join(root, "traits.json"))

      yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
      const evaluated = yield* client.callTool({ name: "evaluate", arguments: {} })
      assert.isNotTrue(evaluated.isError)
      const working = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.notInclude(working, "Traits cannot run")
      assert.deepEqual(evaluated.structuredContent, {
        report: {
          files: [{ path: "a.ts", incomplete: [{ trait: "example", reason: { _tag: "ModelUnavailable" } }] }],
          guidance: {}
        }
      })
    })
  )
})
