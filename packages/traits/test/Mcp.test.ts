import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, ConfigProvider, Context, Effect, FileSystem, Layer, Path } from "effect"
import { McpProtocol, McpTest } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Budget from "../Budget/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Mcp from "../Mcp/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as Mutex from "../util/Mutex.ts"
import * as Registry from "./Registry.ts"
import * as TempRepo from "./TempRepo.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Mcp", (it) => {
  it.effect(
    "lists evaluate, reports what needs attention, asks for a budget, and returns setup failures as tool errors",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const root = yield* TempRepo.make({
          "a.ts": "export {}",
          "traits/example.md":
            '---\nname: example\npath: "**/*.ts"\npurpose: Explain why.\nassertion: Check this.\n---\n'
        })
        const services = yield* Layer.build(
          Layer.mergeAll(
            Budget.layer(),
            DefaultSegmenter.layer,
            Registry.layerLatest(PackageJson.version),
            ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })),
            TraitsState.layerFromFs.pipe(Layer.provide(Mutex.layer(root)))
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
        const declined = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isTrue(declined.isError)
        const [reason] = declined.content
        assert.include(reason?.type === "text" ? reason.text : "", "No budget was approved")

        const budget = Context.get(services, Budget.CurrentBudget)
        yield* budget.add(1)
        const evaluated = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isNotTrue(evaluated.isError)
        const working = yield* Mcp.instructions.pipe(Effect.provide(services))
        assert.notInclude(working, "Traits cannot run")
        const outdated = yield* Mcp.instructions.pipe(
          Effect.provide(Registry.layerLatest("999.0.0")),
          Effect.provide(services)
        )
        assert.notInclude(outdated, "Traits cannot run")
        assert.include(outdated, "Update the traits package to 999.0.0")
        assert.deepEqual(evaluated.structuredContent, {
          report: {
            files: [{ path: "a.ts", incomplete: [{ trait: "example", reason: { _tag: "InvalidModelResponse" } }] }],
            guidance: {}
          }
        })

        yield* budget.charge(1)
        const exhausted = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.deepEqual(exhausted.structuredContent, {
          report: {
            files: [{ path: "a.ts", incomplete: [{ trait: "example", reason: { _tag: "BudgetExhausted" } }] }],
            guidance: {}
          }
        })
      })
  )
})
