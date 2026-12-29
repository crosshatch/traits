import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  FileSystem,
  flow,
  HashMap,
  Layer,
  Option,
  Path,
  pipe,
  Queue,
  Record,
  Runtime,
  Schema as S,
  Stream,
  String
} from "effect"
import { McpProtocol, McpSchema, McpServer, McpTest, Tool, Toolkit } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"
import type { HttpClient } from "effect/http"
import { ChildProcess } from "effect/process"
import { TestClock } from "effect/testing"

import {
  AllowanceError,
  AllowanceErrorReason,
  AllowanceStore,
  AllowanceWindow,
  Spend,
  unpricedWarning
} from "../Allowance/index.ts"
import { IncompleteAssessmentReason } from "../Assessment/index.ts"
import { CheckResult } from "../Check/index.ts"
import { Database, DatabaseProvider } from "../Database/index.ts"
import { EvolveInput, PlacedChange, TraitChanges } from "../Evolution/index.ts"
import { Journal, Lineage } from "../experimental/Journal/index.ts"
import { GitRoot } from "../Git/index.ts"
import * as Inheritance from "../Inheritance/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as Mcp from "../Mcp/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as ProjectLock from "../ProjectLock/index.ts"
import * as Report from "../Report/index.ts"
import { Findings } from "../Review/index.ts"
import { Digest, FilePin, Reason, TokenCount, Money } from "../schema/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Tension from "../Tension/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as ContextUtil from "../util/ContextUtil.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as TestScores from "./TestScores.ts"

const commit = Effect.fnUntraced(function* (root: string) {
  yield* ChildProcess.make("git", ["-C", root, "add", "--", "."]).pipe(ProcessUtil.run, ProcessUtil.checked)
  yield* ChildProcess.make("git", [
    "-C",
    root,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "commit",
    "-qm",
    "Snapshot"
  ]).pipe(ProcessUtil.run, ProcessUtil.checked)
})

const setup = Effect.fnUntraced(function* (
  http: Layer.Layer<HttpClient.HttpClient> = Registry.layerLatest(PackageJson.version)
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* TempRepo.make({
    "a.ts": "export {}",
    "traits/example.md": '---\nname: example\npath: "**/*.ts"\npurpose: Explain why.\nassertion: Check this.\n---\n'
  })
  const services = yield* Layer.build(
    Layer.mergeAll(
      DefaultSegmenter.layer,
      Layer.succeed(UpdateNotice.UpdateNotice, Option.none()),
      Layer.succeed(DatabaseProvider, LocalDatabase.layerFromGitRoot),
      http,
      ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })),
      ProjectLock.layer.pipe(
        Layer.provideMerge(TraitsSession.layer),
        Layer.provideMerge(LocalDatabase.layerFromGitRoot)
      )
    ).pipe(Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined })))
  )
  const client = yield* McpTest.makeClient(Mcp.layer, {
    protocols: [McpProtocol.v2025_11_25]
  }).pipe(Effect.provide(services))

  yield* Journal.enable.pipe(Effect.provide(services))
  return { fs, path, root, services, client, readJournal: Journal.read.pipe(Effect.provide(services)) }
})

const promptSession = Effect.gen(function* () {
  const context = yield* ContextUtil.pick(Mcp.AllowancePrompts.PromptSession, TraitsSession.TraitsSession)
  const { availability, requestFunding, configureUnpriced, resume, submit } = Mcp.AllowancePrompts
  return {
    availability: Effect.provide(availability, context),
    requestFunding: Effect.provide(requestFunding, context),
    configureUnpriced: Effect.provide(configureUnpriced, context),
    resume: Effect.provide(resume, context),
    submit: flow(submit, Effect.provide(context))
  }
}).pipe(Effect.provide(Mcp.AllowancePrompts.layer))

const formClient = (elicit: McpSchema.McpReverseClient["elicit"], clientId = 1) => {
  const clientInfo = McpSchema.Implementation.make({ name: "test", version: "1" })
  const capabilities = McpSchema.ClientCapabilities.make({ elicitation: { form: {} } })
  return Layer.succeed(McpSchema.McpServerClient, {
    clientId,
    protocolVersion: "2025-11-25",
    clientCapabilities: capabilities,
    clientInfo,
    initializePayload: { protocolVersion: "2025-11-25", capabilities, clientInfo },
    getClient: Effect.succeed({
      listRoots: () => Effect.die("Unexpected roots request"),
      createMessage: () => Effect.die("Unexpected sampling request"),
      elicit
    })
  })
}

/** Each change as a proposal of its own, in tension with the given tensions that name a trait it would write. */
const proposals = (changes: ReadonlyArray<EvolveInput>, tensions: ReadonlyArray<Tension.Tension> = []) =>
  Effect.forEach(
    changes,
    (change) =>
      Effect.map(PlacedChange.fromEvolveInput(change), (placed) => {
        const written = new Set(Array.map(placed.proposed, (trait) => trait.pin.path))
        return {
          original: {
            placed,
            tensions: Array.filter(tensions, (tension) => written.has(tension.first) || written.has(tension.second))
          }
        }
      }),
    { concurrency: 1 }
  )

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Mcp", (it) => {
  it("limits each tool to its declared failure types", () => {
    const funding = AllowanceError.make({ reason: AllowanceErrorReason.cases.Exhausted.make({}) })
    for (const tool of [Mcp.Reflect.Reflect, Mcp.Check.Check, Mcp.SetAllowance.SetAllowance]) {
      const accepts = S.is(tool.failureSchema)
      assert.isTrue(accepts(funding))
      assert.isFalse(accepts(new Error("unexpected")))
    }
    for (const tool of [Mcp.Dismiss.Dismiss, Mcp.Evolve.Evolve, Mcp.Inspect.Inspect]) {
      const accepts = S.is(tool.failureSchema)
      assert.isFalse(accepts(funding))
      assert.isFalse(accepts(new Error("unexpected")))
    }
  })

  it("titles each tool with its verb and the object it acts on", () => {
    for (const tool of Record.values(Mcp.toolkit.tools)) {
      const verb = pipe(tool.name, String.replace(/[A-Z].*$/u, ""), String.capitalize)
      assert.match(
        Context.getOrUndefined(tool.annotations, Tool.Title) ?? "",
        new RegExp(`^${verb}(?: (?:for|from|of|on|to))?(?: [A-Z][a-z]+){1,2}$`, "u"),
        tool.name
      )
    }
  })

  it.effect("returns traits from outside the project one at a time and records each ruling", () =>
    Effect.gen(function* () {
      const { client, services, root, fs, path } = yield* setup()
      const shared = "node_modules/dep/traits/shared.md"
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({ root, file: ".gitignore", content: "node_modules/\n" })
      yield* TempRepo.write({
        root,
        file: shared,
        content: '---\nname: shared\npath: "**/*.rs"\npurpose: Explain why.\nassertion: Check this.\n---\n'
      })
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const digest = yield* Trait.read(shared).pipe(
        Effect.flatMap((trait) => pipe(trait.content, Digest.fromJson(Trait.Trait))),
        Effect.provide(services)
      )
      yield* TestDatabase.seedDistinctComparisons.pipe(
        Effect.provide(TempRepo.layer(root, { inheritance: { "node_modules/dep/traits": { shared: `y:${digest}` } } })),
        Effect.provide(services)
      )
      const instructions = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.notInclude(instructions, "from outside the project awaits review")

      const offered = yield* client.callTool({ name: "inherit", arguments: { directory: "node_modules/dep" } })
      assert.isFalse(offered.isError === true)
      assert.deepInclude<unknown>(offered.structuredContent, { remaining: 1, unreadable: [] })
      const { next } = yield* pipe(
        offered.structuredContent,
        S.decodeUnknownEffect(S.Struct({ next: Inheritance.CandidateAnalysis }), { onExcessProperty: "ignore" })
      )
      assert.deepInclude<unknown>(next, { tensions: [], preview: { flagged: [], incomplete: 0 } })
      assert.deepInclude<unknown>(next.candidate, { path: shared, digest })
      const { prompt } = yield* pipe(
        offered.structuredContent,
        S.decodeUnknownEffect(S.Struct({ prompt: Mcp.Elicitation.Prompt }), { onExcessProperty: "ignore" })
      )
      assert.include(prompt.question, "Recommended: Enable.")
      assert.deepEqual(
        Array.map(prompt.options, (option) => option.label),
        ["Enable", "Disable", "Skip"]
      )
      assert.include(prompt.options[0]?.next, digest)
      const before = yield* client.callTool({ name: "check", arguments: { traits: shared } })
      assert.isTrue(before.isError)

      const stale = yield* client.callTool({
        name: "inherit",
        arguments: { ruling: { path: shared, digest: String.repeat("0", 64), enabled: true } }
      })
      assert.isTrue(stale.isError)
      const local = yield* client.callTool({
        name: "inherit",
        arguments: { ruling: { path: "traits/example.md", digest, enabled: true } }
      })
      assert.isTrue(local.isError)
      const recorded = yield* client.callTool({
        name: "inherit",
        arguments: { ruling: { path: shared, digest, enabled: true } }
      })
      assert.isFalse(recorded.isError === true)
      assert.deepInclude<unknown>(recorded.structuredContent, {
        remaining: 0,
        unreadable: [],
        recorded: { path: shared, digest, enabled: true }
      })
      const saved = yield* fs.readFileString(path.join(root, "traits.json"))
      assert.include(saved, `"node_modules/dep/traits": {\n      "shared": "y:${digest}"`)
      const after = yield* client.callTool({ name: "check", arguments: { traits: shared } })
      assert.isFalse(after.isError === true)

      const disabled = yield* client.callTool({
        name: "inherit",
        arguments: { ruling: { path: shared, enabled: false } }
      })
      assert.isFalse(disabled.isError === true)
      assert.deepInclude<unknown>(disabled.structuredContent, { recorded: { path: shared, enabled: false } })
      const turned = yield* fs.readFileString(path.join(root, "traits.json"))
      assert.include(turned, `"shared": "n:${digest}"`)
      const restored = yield* client.callTool({
        name: "inherit",
        arguments: { ruling: { path: shared, enabled: true } }
      })
      assert.isFalse(restored.isError === true)

      yield* TempRepo.write({
        root,
        file: shared,
        content: '---\nname: shared\npath: "**/*.rs"\npurpose: Explain why.\nassertion: Check that.\n---\n'
      })
      const changed = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.include(changed, "1 trait from outside the project awaits review")

      yield* fs.remove(path.join(root, shared))
      const warned = yield* client.callTool({ name: "check", arguments: {} })
      assert.isFalse(warned.isError === true)
      const { warning } = yield* pipe(
        warned.structuredContent,
        S.decodeUnknownEffect(S.Struct({ warning: S.String }), { onExcessProperty: "ignore" })
      )
      assert.include(warning, `rulings that no longer apply`)
      assert.include(warning, shared)
      const kept = yield* fs.readFileString(path.join(root, "traits.json"))
      assert.include(kept, '"shared"')
      const pruned = yield* client.callTool({ name: "inherit", arguments: {} })
      assert.deepInclude<unknown>(pruned.structuredContent, { remaining: 0, removed: [shared] })
      const dropped = yield* fs.readFileString(path.join(root, "traits.json"))
      assert.notInclude(dropped, '"shared"')
    })
  )

  it.effect("does not check against a trait with a prelude before it is enabled", () =>
    Effect.gen(function* () {
      const { client, services, root } = yield* setup()
      const shared = "node_modules/dep/traits/shared.md"
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({ root, file: ".gitignore", content: "node_modules/\n" })
      yield* TempRepo.write({
        root,
        file: shared,
        content:
          '---\nname: shared\npath: "**/*.ts"\npurpose: Explain why.\nassertion: Check this.\nprelude: List the exports.\n---\n'
      })
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const digest = yield* Trait.read(shared).pipe(
        Effect.flatMap((trait) => pipe(trait.content, Digest.fromJson(Trait.Trait))),
        Effect.provide(services)
      )
      yield* TestDatabase.seedDistinctComparisons.pipe(
        Effect.provide(TempRepo.layer(root, { inheritance: { "node_modules/dep/traits": { shared: `y:${digest}` } } })),
        Effect.provide(services)
      )
      const offered = yield* client.callTool({ name: "inherit", arguments: { directory: "node_modules/dep" } })
      assert.isFalse(offered.isError === true)
      const { next, prompt } = yield* pipe(
        offered.structuredContent,
        S.decodeUnknownEffect(S.Struct({ next: Inheritance.CandidateAnalysis, prompt: Mcp.Elicitation.Prompt }), {
          onExcessProperty: "ignore"
        })
      )
      assert.isUndefined(next.preview)
      assert.include(prompt.question, "List the exports.")
      assert.include(prompt.question, "not checked until enabled")
    })
  )

  it.effect("checks preludes at startup and rechecks the workspace before asking for funding", () =>
    Effect.gen(function* () {
      const { client, services, root } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({
        root,
        file: "traits/example.md",
        content: "---\nname: example\npurpose: Check context.\nprelude: Gather context.\nassertion: Check this.\n---\n"
      })
      const instructions = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.include(instructions, "Running preludes (traits/example.md) needs an agent with read access")
      yield* TempRepo.write({ root, file: "traits/example.md", content: "broken" })
      const result = yield* client.callTool({ name: "check", arguments: {} })
      assert.isTrue(result.isError)
      const [message] = result.content
      assert.include(message?.type === "text" ? message.text : "", "traits/example.md")
    })
  )

  it.effect("reports missing configuration as a reflection tool error", () =>
    Effect.gen(function* () {
      const { client, services, root, path } = yield* setup()
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const result = yield* client.callTool({ name: "reflect", arguments: { insight: "Use JSDoc for public types." } })
      assert.isTrue(result.isError)
      const [message] = result.content
      assert.include(message?.type === "text" ? message.text : "", path.join(root, "traits.json"))
    })
  )

  it.effect("refreshes an idle registry when another worktree funds or pauses the shared allowance", () =>
    Effect.gen(function* () {
      const { root, client, fs } = yield* setup()
      const linked = yield* fs.makeTempDirectoryScoped()
      const writer = yield* Layer.build(
        LocalDatabase.layerFromGitRoot.pipe(
          Layer.merge(TraitsSession.layer),
          Layer.provide(Layer.succeed(GitRoot, { root: linked, main: root }))
        )
      )
      const names = client.listTools().pipe(Effect.map((listed) => Array.map(listed.tools, (tool) => tool.name)))
      const initial = yield* names
      assert.notInclude(initial, "reflect")
      yield* Queue.clear(client.notifications)
      const limit = Money.Usd.make(100)
      yield* AllowanceStore.set(undefined, limit).pipe(Effect.provide(writer))
      const funded = yield* Queue.take(client.notifications)
      assert.strictEqual(funded.method, "notifications/tools/list_changed")
      const active = yield* names
      assert.include(active, "reflect")
      yield* AllowanceStore.pause(limit).pipe(Effect.provide(writer))
      const paused = yield* Queue.take(client.notifications)
      assert.strictEqual(paused.method, "notifications/tools/list_changed")
      const hidden = yield* names
      assert.notInclude(hidden, "check")
      assert.notInclude(hidden, "reflect")
    }).pipe(TestClock.withLive)
  )

  it.effect("announces check when missing prices expire, then reflect when funds return", () =>
    Effect.gen(function* () {
      const { services } = yield* setup()
      const limit = Money.Usd.make(1)
      yield* AllowanceStore.set(undefined, limit).pipe(Effect.provide(services))
      yield* AllowanceStore.record(Spend.Spend.make({ requests: 1, unpricedRequests: 1 })).pipe(
        Effect.provide(services)
      )
      yield* TestClock.adjust(1000)
      yield* AllowanceStore.record(Spend.Spend.make({ requests: 1, cost: limit })).pipe(Effect.provide(services))

      // Start with both blockers in place and no file events to trigger a refresh.
      const client = yield* McpTest.makeClient(Mcp.layer, { protocols: [McpProtocol.v2025_11_25] }).pipe(
        Effect.provide(services),
        Effect.updateService(FileSystem.FileSystem, (fs) => ({ ...fs, watch: () => Stream.empty }))
      )
      const names = client.listTools().pipe(Effect.map((listed) => Array.map(listed.tools, (tool) => tool.name)))
      const initial = yield* names
      assert.notInclude(initial, "check")
      assert.notInclude(initial, "reflect")
      yield* Queue.clear(client.notifications)

      yield* TestClock.adjust(AllowanceWindow - 1000)
      const prompt = yield* Queue.clear(client.notifications)
      assert.deepEqual(
        Array.map(prompt, (request) => request.method),
        ["notifications/tools/list_changed"]
      )
      const exhausted = yield* names
      assert.include(exhausted, "check")
      assert.notInclude(exhausted, "reflect")

      yield* TestClock.adjust(1000)
      const funded = yield* Queue.clear(client.notifications)
      assert.deepEqual(
        Array.map(funded, (request) => request.method),
        ["notifications/tools/list_changed"]
      )
      const active = yield* names
      assert.include(active, "reflect")
    })
  )

  it.effect("only announces changes to the visible tool set", () =>
    Effect.gen(function* () {
      let remaining = 2
      const toolkit = Toolkit.make(Tool.make("consume", { success: S.Int }), Tool.make("status", { success: S.Int }))
      const state = Effect.sync(() => remaining)
      const server = McpServer.toolkit(toolkit).pipe(
        Layer.provide(Mcp.toolVisibility({ toolkit, state, rules: { consume: (count) => count > 0 } })),
        Layer.provide(
          toolkit.toLayer({
            consume: () => Effect.sync(() => --remaining),
            status: () => state
          })
        )
      )
      const client = yield* McpTest.makeClient(server, { protocols: [McpProtocol.v2025_11_25] })
      const names = client.listTools().pipe(Effect.map((listed) => Array.map(listed.tools, (tool) => tool.name)))
      const consume = client.callTool({ name: "consume", arguments: {} })
      const initial = yield* names
      assert.deepEqual(initial, ["consume", "status"])
      yield* Queue.clear(client.notifications)
      yield* consume
      const unchanged = yield* Queue.clear(client.notifications)
      assert.isEmpty(unchanged)
      yield* consume
      const changed = yield* Queue.clear(client.notifications)
      assert.deepEqual(
        Array.map(changed, (request) => request.method),
        ["notifications/tools/list_changed"]
      )
      const visible = yield* names
      assert.deepEqual(visible, ["status"])
      const stale = yield* Effect.flip(consume)
      assert.include(stale.message, "not found")
      assert.strictEqual(remaining, 0)
    })
  )

  it.effect("hides paid tools when allowance reads fail and reports the error on explicit resume", () =>
    Effect.gen(function* () {
      const { client, services, root } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      const db = Context.get(services, Database)
      yield* db.$client.unsafe("ALTER TABLE allowances RENAME TO unavailable")
      const { tools } = yield* client.listTools()
      assert.deepEqual(
        Array.map(tools, (tool) => tool.name),
        ["inspect", "dismiss", "evolve", "proposeTraits", "setAllowance"]
      )
      const result = yield* client.callTool({ name: "setAllowance", arguments: {} })
      assert.isTrue(result.isError)
      const [message] = result.content
      assert.include(message?.type === "text" ? message.text : "", "no such table: allowances")
    })
  )

  it.effect("hides paid tools after a decline, blocks stale calls and advertises them again on resume", () =>
    Effect.gen(function* () {
      const { client, services, root } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* AllowanceStore.pause(undefined).pipe(Effect.provide(services))
      const names = client.listTools().pipe(Effect.map((listed) => Array.map(listed.tools, (tool) => tool.name)))
      const paused = yield* names
      assert.deepEqual(paused, ["inspect", "dismiss", "evolve", "proposeTraits", "setAllowance"])
      const stale = yield* Effect.flip(client.callTool({ name: "check", arguments: {} }))
      assert.include(stale.message, "not found")
      yield* Queue.takeAll(client.notifications)
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const resumed = yield* client.callTool({ name: "setAllowance", arguments: {} })
      assert.isNotTrue(resumed.isError)
      const change = yield* Queue.take(client.notifications)
      assert.strictEqual(change.method, "notifications/tools/list_changed")
      const active = yield* names
      assert.include(active, "check")
      assert.include(active, "reflect")
      assert.notInclude(active, "derive")
    })
  )

  it.effect("keeps proposals local while paid MCP work is paused with a positive balance", () =>
    Effect.gen(function* () {
      let requests = 0
      const { client, root, services } = yield* setup(
        Registry.layer(() => {
          requests++
          return Response.json({})
        })
      )
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"elicitation":"client"}'
      })
      const limit = Money.Usd.make(1)
      yield* AllowanceStore.set(undefined, limit).pipe(Effect.provide(services))
      yield* AllowanceStore.pause(limit).pipe(Effect.provide(services))
      const reply = yield* client.callTool({
        name: "proposeTraits",
        arguments: {
          changes: [
            {
              after: [{ directory: "traits", trait: { name: "new", purpose: "Test.", assertion: "Do this." } }],
              reason: "Add."
            }
          ]
        }
      })
      assert.isFalse(reply.isError === true)
      assert.strictEqual(requests, 0)
      yield* AllowanceStore.assertAvailable.pipe(Effect.provide(services))
    })
  )

  it.effect("resumes a paused checkout with available funds without increasing the limit", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.pause(Money.Usd.make(100))
      const session = yield* promptSession
      const client = formClient(() => Effect.die("Unexpected prompt"))
      const paused = yield* session.availability
      assert.strictEqual(paused, "paused")
      const resumed = yield* session.resume.pipe(Effect.provide(client))
      assert.strictEqual(resumed._tag, "Available")
      const balance = yield* AllowanceStore.status
      assert.isFalse(balance.paused)
      assert.strictEqual(balance.limit, 100)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(100))))
  )

  it.effect("binds delegated allowance answers to the requesting client and the displayed limit", () =>
    Effect.gen(function* () {
      const session = yield* promptSession
      const request = yield* session.resume
      if (request._tag !== "InputRequired") {
        return yield* Effect.die("Expected a delegated question")
      }
      const repeated = yield* session.resume
      assert.deepEqual(repeated, request)
      const answer = {
        requestId: request.requestId,
        prompt: Mcp.AllowancePrompts.PromptAnswer.cases.Amount.make({
          choice: Mcp.AllowancePrompts.AmountChoice.cases.Fund.make({ value: Money.Unlimited })
        })
      }
      const other = formClient(() => Effect.die("Unexpected prompt"), 2)
      const foreign = yield* session.submit(answer).pipe(Effect.provide(other), Effect.flip)
      assert.strictEqual(foreign._tag, "AllowanceChangedError")
      const pending = yield* session.requestFunding
      assert.deepEqual(pending, request)
      yield* AllowanceStore.set(undefined, Money.Usd.make(100))
      const stale = yield* Effect.flip(session.submit(answer))
      assert.strictEqual(stale._tag, "AllowanceChangedError")
      const unchanged = yield* AllowanceStore.status
      assert.strictEqual(unchanged.limit, 100)
      const consumed = yield* Effect.flip(session.submit(answer))
      assert.strictEqual(consumed._tag, "AllowanceChangedError")
    }).pipe(
      Effect.provide([
        TempAllowance.layer(),
        TempRepo.layer("/", { elicitation: "client" }),
        formClient(() => Effect.die("Unexpected native prompt"))
      ])
    )
  )

  it.effect("applies delegated cancellation, decline and explicit resumption through setAllowance", () =>
    Effect.gen(function* () {
      const { root, client, services } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"elicitation":"client"}'
      })
      const answer = Effect.fnUntraced(function* (choice: typeof Mcp.AllowancePrompts.AmountChoice.Encoded) {
        const question = yield* client.callTool({ name: "setAllowance", arguments: {} })
        const { status } = yield* pipe(
          question.structuredContent,
          S.decodeUnknownEffect(Mcp.SetAllowance.SetAllowance.successSchema)
        )
        if (status._tag !== "InputRequired") {
          return yield* Effect.die("Expected a delegated question")
        }
        return yield* client
          .callTool({
            name: "setAllowance",
            arguments: { answer: { requestId: status.requestId, prompt: { _tag: "Amount", choice } } }
          })
          .pipe(Effect.map((result) => result.structuredContent))
      })
      const cancelled = yield* answer({ _tag: "Cancel" })
      assert.deepEqual(cancelled, { status: Mcp.AllowancePrompts.AllowanceOutcome.cases.Cancelled.make({}) })
      const afterCancel = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.isFalse(afterCancel.paused)
      const declined = yield* answer({ _tag: "Decline" })
      assert.deepEqual(declined, { status: Mcp.AllowancePrompts.AllowanceOutcome.cases.Declined.make({}) })
      const afterDecline = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.isTrue(afterDecline.paused)
      const resumed = yield* answer({ _tag: "Fund", value: -1 })
      assert.deepEqual(resumed, { status: Mcp.AllowancePrompts.AllowanceOutcome.cases.Available.make({}) })
      const afterResume = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.strictEqual(afterResume.limit, -1)
    })
  )

  it.effect("cancellation pauses this session without persisting a refusal", () =>
    Effect.gen(function* () {
      const client = formClient(() => Effect.succeed(McpSchema.ElicitDeclineResult.make({ action: "cancel" })))
      const session = yield* promptSession
      const result = yield* session.resume.pipe(Effect.provide(client))
      assert.strictEqual(result._tag, "Cancelled")
      const paused = yield* session.availability
      assert.strictEqual(paused, "paused")
      const blocked = yield* session.requestFunding.pipe(
        Effect.provide(formClient(() => Effect.die("Unexpected automatic prompt after cancellation")))
      )
      assert.strictEqual(blocked._tag, "Exhausted")
      const next = yield* promptSession
      const fresh = yield* next.availability
      assert.strictEqual(fresh, "prompt")
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("hides reflection in funded child agents even for cached tool calls", () =>
    Effect.gen(function* () {
      const { services } = yield* setup()
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const client = yield* McpTest.makeClient(Mcp.layer, {
        protocols: [McpProtocol.v2025_11_25]
      }).pipe(Effect.provide(Context.add(services, TraitsSession.TraitsSession, { id: "parent", nested: true })))
      const { tools } = yield* client.listTools()
      const names = Array.map(tools, (tool) => tool.name)
      assert.include(names, "check")
      assert.notInclude(names, "reflect")
      assert.notInclude(names, "proposeTraits")
      const error = yield* Effect.flip(client.callTool({ name: "reflect", arguments: { insight: "Use Match." } }))
      assert.include(error.message, "not found")
    })
  )

  it.effect("delegates forms with nested fields before sending a native prompt", () =>
    Effect.gen(function* () {
      const result = yield* Mcp.Elicitation.make({
        message: "Choose a project.",
        schema: S.Struct({ project: S.Struct({ name: S.String }) }),
        instructions: "Ask for the project name."
      }).pipe(Effect.provide(formClient(() => Effect.die("Unexpected native prompt"))))
      if (result.action !== "client") {
        return assert.fail("Expected client delegation")
      }
      assert.deepEqual(result.prompt, { question: "Choose a project.", options: [] })
      assert.include(result.instructions, "verbatim")
      assert.include(result.instructions, "Ask for the project name.")
      assert.include(Mcp.Elicitation.text(result), "Choose a project.")
    })
  )

  it.effect("returns the exact evolution of each trait the user checks and accepts", () =>
    Effect.gen(function* () {
      const candidate = {
        directory: "traits",
        trait: {
          name: "document-types",
          path: ["**/*.ts", "**/*.tsx"],
          content: "type ",
          subject: "Public types",
          assertion: "Document exported types.",
          purpose: "Explain types on hover.",
          prelude: "List exports.",
          body: "Exclude generated types."
        }
      }
      const other = { directory: "more.traits", trait: { name: "name-errors", purpose: "Recognize errors by name." } }
      const question =
        "Adopt the trait “document-types”?\n\nApplies to: Public types\n\nAssertion: Document exported types.\n\nRuns an agent before each check.\n\nSave in: traits/ (create)"
      const second =
        "Adopt the trait “name-errors”?\n\nGuidance only: Recognize errors by name.\n\nSave in: more.traits/ (create)"
      const adding = (draft: typeof candidate | typeof other) => ({ after: [draft], reason: draft.trait.purpose })
      const changes = yield* pipe([adding(candidate), adding(other)], S.decodeUnknownEffect(S.Array(EvolveInput)))
      const namesakes = yield* pipe(
        [adding(other), adding({ ...other, directory: "traits" })],
        S.decodeUnknownEffect(TraitChanges)
      )
      assert.lengthOf(namesakes, 2)
      const propose = (
        elicit: McpSchema.McpReverseClient["elicit"],
        selection?: Parameters<typeof TempRepo.layer>[1]
      ) =>
        proposals(changes).pipe(
          Effect.flatMap(Mcp.TraitAdoption.propose),
          Effect.provide([formClient(elicit), TempRepo.layer("/", selection)])
        )
      const review = yield* propose(() => Effect.die("Unexpected native prompt"), { elicitation: "client" })
      if (review.status._tag !== "Review") {
        return assert.fail("Expected a review")
      }
      assert.include(review.instructions, "native interactive question")
      assert.include(review.instructions, "verbatim")
      assert.include(review.instructions, "one dialog")
      assert.notInclude(review.instructions, candidate.trait.assertion)
      assert.deepEqual(
        Array.map(review.status.proposals, (proposal) => proposal.prompt.question),
        [question, second]
      )
      assert.deepEqual<unknown>(
        Array.map(review.status.proposals, (proposal) => proposal.adoptions.Adopt?.evolution),
        [
          { after: [candidate], reason: candidate.trait.purpose },
          { after: [other], reason: other.trait.purpose }
        ]
      )
      for (const { prompt } of review.status.proposals) {
        assert.deepEqual(
          Array.map(prompt.options, (option) => option.label),
          ["Adopt", "Skip"]
        )
        assert.include(prompt.options[0]?.next ?? "", "Call evolve")
      }
      for (const content of [{}, { proposal1: true }]) {
        const malformed = yield* propose(() =>
          Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content }))
        )
        assert.strictEqual(malformed.status._tag, "Failed")
      }
      const accept = (content: Record<string, boolean>) =>
        propose((request) => {
          assert.strictEqual(request.message, `${question}\n\n---\n\n${second}`)
          if (!("requestedSchema" in request)) {
            return Effect.die("Expected form elicitation")
          }
          assert.deepEqual(request.requestedSchema.required, ["proposal1", "proposal2"])
          assert.strictEqual(request.requestedSchema.properties.proposal2?.default, false)
          return Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content }))
        })
      const partial = yield* accept({ proposal1: false, proposal2: true })
      if (partial.status._tag !== "Approved") {
        return assert.fail("Expected approval")
      }
      assert.include(partial.instructions, "Call evolve separately")
      assert.deepEqual<unknown>(partial.status.adoptions, [
        { evolution: { after: [other], reason: other.trait.purpose } }
      ])
      const approved = yield* accept({ proposal1: true, proposal2: true })
      if (approved.status._tag !== "Approved") {
        return assert.fail("Expected approval")
      }
      assert.deepEqual<unknown>(approved.status.adoptions, [
        { evolution: { after: [candidate], reason: candidate.trait.purpose } },
        { evolution: { after: [other], reason: other.trait.purpose } }
      ])
      for (const reply of [
        McpSchema.ElicitDeclineResult.make({ action: "decline" }),
        McpSchema.ElicitDeclineResult.make({ action: "cancel" }),
        McpSchema.ElicitAcceptResult.make({
          action: "accept",
          content: { proposal1: false, proposal2: false }
        })
      ]) {
        const result = yield* propose(() => Effect.succeed(reply))
        assert.strictEqual(result.status._tag, "Dismissed")
      }
      const failed = yield* propose(
        () =>
          new McpSchema.McpReverseOperationError({
            operation: "elicitation/create",
            cause: new Error("Connection lost")
          })
      )
      assert.strictEqual(failed.status._tag, "Failed")
    })
  )

  it.effect(
    "describes a change to existing traits by what it replaces and what it would still be in tension with",
    () =>
      Effect.gen(function* () {
        const file = (name: string) => `---\nname: ${name}\npurpose: Test.\n---\n`
        const root = yield* TempRepo.make({
          "traits/a.md": file("a"),
          "traits/b.md": file("b"),
          "more.traits/c.md": file("c")
        })
        const changes = yield* pipe(
          [
            {
              before: ["traits/a.md", "traits/b.md"],
              after: [{ trait: { name: "b", purpose: "Test.", assertion: "Do both." } }],
              reason: "They say the same thing."
            },
            {
              before: ["more.traits/c.md"],
              after: [{ trait: { name: "d", purpose: "One." } }, { trait: { name: "e", purpose: "Two." } }],
              reason: "Two practices."
            },
            { before: ["traits/a.md"], reason: "Obsolete." }
          ],
          S.decodeEffect(S.Array(EvolveInput))
        )
        const tension = yield* pipe(
          { first: "traits/b.md", second: "more.traits/c.md", relation: "overlap", probability: 0.8 },
          S.decodeEffect(Tension.Tension)
        )
        const inTension = yield* proposals(changes, [tension]).pipe(
          Effect.flatMap(Mcp.TraitAdoption.propose),
          Effect.provide([formClient(() => Effect.die("Unexpected native prompt")), TempRepo.layer(root)])
        )
        if (inTension.status._tag !== "Reconcile") {
          return assert.fail("Expected a reconciliation")
        }
        assert.deepEqual<unknown>(inTension.status.changes, [{ change: changes[0], tensions: [tension] }])
        assert.include(inTension.instructions, "Do not ask the user yet.")
        assert.include(inTension.instructions, "For an overlap, extract the shared practice")
        assert.notInclude(inTension.instructions, "For a contradiction")
        assert.include(inTension.instructions, "{ change, alternatives }")
        const narrowed = yield* pipe(
          {
            before: ["traits/a.md", "traits/b.md"],
            after: [{ trait: { name: "b", purpose: "Test.", subject: "Errors", assertion: "Do both." } }],
            reason: "Leave the rest to c."
          },
          S.decodeEffect(EvolveInput)
        )
        const reconciled = Effect.gen(function* () {
          const [first, ...rest] = yield* proposals(changes, [tension])
          if (first === undefined) {
            return assert.fail("Expected a proposal")
          }
          const placed = yield* PlacedChange.fromEvolveInput(narrowed)
          return yield* Mcp.TraitAdoption.propose([{ ...first, alternatives: [{ placed, tensions: [] }] }, ...rest])
        })
        const reconciling = (
          elicit: McpSchema.McpReverseClient["elicit"],
          selection?: { readonly elicitation: "client" }
        ) => Effect.provide(reconciled, [formClient(elicit), TempRepo.layer(root, selection)])
        const review = yield* reconciling(() => Effect.die("Unexpected native prompt"), { elicitation: "client" })
        if (review.status._tag !== "Review") {
          return assert.fail("Expected a review")
        }
        assert.deepEqual(
          Array.map(review.status.proposals, (proposal) => proposal.prompt.question),
          [
            "How should this change settle its tension with existing traits?\n\nProposed: Merge traits/a.md and traits/b.md into “b”\n\nAssertion: Do both.\n\nSave as: traits/b.md\n\nReason: They say the same thing.\n\nIn tension with more.traits/c.md: overlap (0.80).\n\nOption 1: Merge traits/a.md and traits/b.md into “b”\n\nApplies to: Errors\n\nAssertion: Do both.\n\nSave as: traits/b.md\n\nReason: Leave the rest to c.\n\nKeep both adopts the change as first proposed and records that its traits can stand together, so the tension is no longer reported.",
            "Split more.traits/c.md into “d” and “e”?\n\n“d”\n\nGuidance only: One.\n\nSave as: more.traits/d.md\n\n“e”\n\nGuidance only: Two.\n\nSave as: more.traits/e.md\n\nReason: Two practices.",
            "Remove traits/a.md?\n\nReason: Obsolete."
          ]
        )
        assert.deepEqual(
          Array.map(review.status.proposals, (proposal) =>
            Array.map(proposal.prompt.options, (option) => option.label)
          ),
          [
            ["Option 1", "Keep both", "Skip"],
            ["Adopt", "Skip"],
            ["Adopt", "Skip"]
          ]
        )
        const dismissals = [
          {
            first: "traits/b.md",
            second: "more.traits/c.md",
            reason: "The user chose to keep both when adopting the change."
          }
        ]
        const version = (name: string, path: string) => FilePin.fromInput({ path, content: file(name) })
        const expected = [yield* version("a", "traits/a.md"), yield* version("b", "traits/b.md")]
        const split = { evolution: changes[1], expected: [yield* version("c", "more.traits/c.md")] }
        assert.deepEqual<unknown>(review.status.proposals[0]?.adoptions, {
          "Option 1": { evolution: narrowed, expected },
          "Keep both": { evolution: changes[0], expected, dismissals }
        })
        const answer = (choice: string) =>
          reconciling(() =>
            Effect.succeed(
              McpSchema.ElicitAcceptResult.make({
                action: "accept",
                content: { proposal1: choice, proposal2: true, proposal3: false }
              })
            )
          )
        const kept = yield* answer("Keep both")
        if (kept.status._tag !== "Approved") {
          return assert.fail("Expected approval")
        }
        assert.deepEqual<unknown>(kept.status.adoptions, [{ evolution: changes[0], expected, dismissals }, split])
        const settled = yield* answer("Option 1")
        if (settled.status._tag !== "Approved") {
          return assert.fail("Expected approval")
        }
        assert.deepEqual<unknown>(settled.status.adoptions, [{ evolution: narrowed, expected }, split])
        const unreadable = yield* pipe(
          { before: ["traits/missing.md"], reason: "Remove." },
          S.decodeEffect(EvolveInput),
          Effect.flatMap(PlacedChange.fromEvolveInput),
          Effect.provide(TempRepo.layer(root)),
          Effect.flip
        )
        if (unreadable._tag !== "EvolutionError") {
          return assert.fail(unreadable.message)
        }
        assert.strictEqual(unreadable.reason._tag, "UnreadableTrait")
        assert.match(unreadable.message, /^Could not read trait traits\/missing\.md: /u)
        const homeless = yield* pipe(
          { after: [{ trait: { name: "homeless", purpose: "Test" } }], reason: "Add." },
          S.decodeEffect(EvolveInput),
          Effect.flatMap(PlacedChange.fromEvolveInput),
          Effect.provide(TempRepo.layer(root)),
          Effect.flip
        )
        assert.deepInclude(homeless, {
          _tag: "EvolutionError",
          reason: { _tag: "MissingDirectory", name: "homeless" }
        })
      })
  )

  it("rejects malformed changes before asking for approval", () => {
    const adding = (name: string, directory?: string) => ({
      after: [{ ...(directory !== undefined && { directory }), trait: { name, purpose: "Test" } }],
      reason: "Test"
    })
    for (const changes of [
      {},
      [],
      [{ reason: "Test" }],
      [{ after: [{ directory: "traits", trait: { name: "a", purpose: "Test" } }] }],
      [adding("a", "../outside.traits")],
      Array.map(["a", "b", "c", "d", "e"], (name) => adding(name, "traits")),
      [{ change: adding("a", "traits"), alternatives: [] }],
      [
        {
          change: adding("a", "traits"),
          alternatives: Array.map(["b", "c", "d", "e"], (name) => adding(name, "traits"))
        }
      ]
    ]) {
      assert.isFalse(pipe(changes, S.is(TraitChanges)))
    }
    assert.isTrue(
      pipe(
        [
          adding("a", "traits"),
          { before: ["traits/b.md", "traits/c.md"], after: adding("b").after, reason: "Merge." },
          {
            change: adding("c", "traits"),
            alternatives: [{ before: ["traits/c.md"], after: adding("c").after, reason: "Revise." }]
          }
        ],
        S.is(TraitChanges)
      )
    )
  })

  it.effect("returns the related traits for drafting, then proposes the client's change without rescreening", () =>
    Effect.gen(function* () {
      let requests = 0
      const choice = ({
        name,
        chosen,
        values
      }: {
        readonly name: string
        readonly chosen: string
        readonly values: Record<string, number>
      }) => ({
        name,
        type: "choice",
        choice: chosen,
        confidence: values[chosen],
        probabilities: Array.map(Record.toEntries(values), ([value, probability]) => ({ value, probability }))
      })
      const screened = (probability: number) =>
        choice({
          name: "convention",
          chosen: probability > 0.5 ? "derive" : "skip",
          values: { derive: probability, skip: 1 - probability }
        })
      const answers = [
        screened(0.65),
        choice({
          name: "t0",
          chosen: "refines",
          values: { covered: 0.1, contradicts: 0.1, refines: 0.7, unrelated: 0.1 }
        }),
        choice({
          name: "c0",
          chosen: "contradiction",
          values: { duplicate: 0, contradiction: 0.9, overlap: 0, distinct: 0.1 }
        }),
        screened(0.649),
        screened(0.1)
      ]
      const { client, root, services, readJournal } = yield* setup(
        Registry.layer(() => {
          requests++
          return Response.json({
            model: "gpt",
            answers: [answers[requests - 1]],
            usage: {
              input_tokens: 30,
              input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
              output_tokens: 2,
              output_tokens_details: { reasoning_tokens: 0 },
              total_tokens: 32
            }
          })
        })
      )
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      const instructions = yield* Mcp.instructions.pipe(Effect.provide(services))
      const reflect = (insight: string) => client.callTool({ name: "reflect", arguments: { insight } })
      const feedback = "The user asked for JSDoc on type aliases so hover shows domain documentation."
      const unfunded = yield* Effect.flip(reflect(feedback))
      assert.include(unfunded.message, "not found")
      assert.strictEqual(requests, 0)
      yield* AllowanceStore.set(undefined, Money.Unlimited).pipe(Effect.provide(services))
      const { tools } = yield* client.listTools()
      const { description } = Option.getOrThrow(Array.findFirst(tools, (tool) => tool.name === "reflect"))
      assert.isDefined(description)
      for (const guidance of [instructions, description]) {
        assert.match(guidance, /^Call reflect first for every user message or review comment when available\.\n/u)
        assert.include(guidance, "Before answering or doing other work, screen each message once.")
        assert.include(guidance, "Do not wait for implementation approval or combine messages")
        assert.include(guidance, "Skip replies that only accept or decline a pending trait proposal")
      }
      const reflection = yield* reflect(feedback)
      const { outcome } = yield* pipe(
        reflection.structuredContent,
        S.decodeUnknownEffect(Mcp.Reflect.Reflect.successSchema)
      )
      if (outcome._tag !== "Draft") {
        return assert.fail("Expected a draft")
      }
      assert.deepEqual<unknown>(outcome.related, [
        { trait: "traits/example.md", relation: "refines", probability: 0.7 }
      ])
      assert.deepEqual<unknown>(outcome.directories, ["traits"])
      assert.include(outcome.instructions, "minimal, self-contained")
      assert.include(outcome.instructions, "lists that trait in before")
      assert.include(outcome.instructions, "one fenced diff per comparison")
      assert.include(outcome.instructions, "proposeTraits")
      assert.strictEqual(requests, 2)

      const change = {
        after: [
          {
            directory: "traits",
            trait: { name: "document-types", purpose: "Help readers.", assertion: "Document public type aliases." }
          }
        ],
        reason: "Hover shows domain documentation."
      }
      const proposeTraits = (changes: ReadonlyArray<unknown>) =>
        client
          .callTool({ name: "proposeTraits", arguments: { changes } })
          .pipe(
            Effect.flatMap((result) =>
              pipe(result.structuredContent, S.decodeUnknownEffect(Mcp.ProposeTraits.ProposeTraits.successSchema))
            )
          )
      const inTension = yield* proposeTraits([change])
      if (inTension.status._tag !== "Reconcile") {
        return assert.fail("Expected a reconciliation")
      }
      assert.deepEqual<unknown>(
        Array.map(inTension.status.changes, ({ change, tensions }) => ({
          change,
          tensions: Array.map(tensions, (tension) => `${tension.second} ${tension.relation}`)
        })),
        [{ change, tensions: ["traits/example.md contradiction"] }]
      )
      assert.include(inTension.instructions, "For a contradiction")
      assert.strictEqual(requests, 3)
      const replacing = {
        before: ["traits/example.md"],
        after: change.after,
        reason: "Documentation on hover replaces the old trait."
      }
      const { status } = yield* proposeTraits([{ change, alternatives: [replacing] }])
      if (status._tag !== "Review") {
        return assert.fail("Expected a review")
      }
      const [proposed, ...rest] = status.proposals
      if (proposed === undefined) {
        return assert.fail("Expected a proposal")
      }
      assert.lengthOf(rest, 0)
      const { prompt, adoptions } = proposed
      assert.include(prompt.question, "Proposed: Adopt the trait “document-types”")
      assert.include(prompt.question, "Save in: traits/")
      assert.include(prompt.question, "In tension with traits/example.md: contradiction (0.90).")
      assert.include(prompt.question, "Option 1: Replace traits/example.md with “document-types”")
      assert.deepEqual(
        Array.map(prompt.options, (option) => option.label),
        ["Option 1", "Keep both", "Skip"]
      )
      assert.include(prompt.options[1]?.next ?? "", "Keep both")
      assert.deepEqual<unknown>(adoptions["Option 1"]?.evolution, replacing)
      assert.strictEqual(requests, 3)
      const keptBoth = adoptions["Keep both"]
      if (keptBoth === undefined) {
        return assert.fail("Expected a keep-both adoption")
      }
      const saved = yield* client.callTool({ name: "evolve", arguments: keptBoth })
      assert.deepEqual(saved.structuredContent, { before: [], after: ["traits/document-types.md"] })
      const detection = yield* Trait.traits.pipe(
        Effect.flatMap((traits) => Tension.detect({ traits })),
        Effect.provide(TempRepo.layer(root)),
        Effect.provide(services)
      )
      assert.isEmpty(detection.tensions)
      assert.lengthOf(detection.dismissed, 1)
      assert.strictEqual(requests, 3)

      const uncertain = yield* reflect("Maybe change this?")
      assert.deepEqual(uncertain.structuredContent, { outcome: { _tag: "None" } })
      const routine = yield* reflect("The user asked for the status of a pull request.")
      assert.deepEqual(routine.structuredContent, { outcome: { _tag: "None" } })
      yield* AllowanceStore.set(Money.Unlimited, Money.Usd.make(1)).pipe(Effect.provide(services))
      const exhausted = yield* Effect.flip(reflect(feedback))
      assert.include(exhausted.message, "not found")
      assert.strictEqual(requests, 5)
      const balance = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.strictEqual(balance.spend.unpricedRequests, 5)
      const history = yield* readJournal
      assert.strictEqual(history.evolutions.size, 1)
    })
  )

  const unchecked = (...files: ReadonlyArray<string>) =>
    `${files.length} file${files.length === 1 ? " changed since the latest check and is" : "s changed since the latest check and are"} unchecked: ${Array.join(files, ", ")}. Call check before reporting completion.`

  const unanswered = Registry.layer(() =>
    Response.json({
      model: "gpt",
      answers: [],
      usage: {
        input_tokens: 20,
        input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
        output_tokens: 0,
        output_tokens_details: { reasoning_tokens: 0 },
        total_tokens: 20
      }
    })
  )

  it.effect("names files changed since the latest check when reflecting", () =>
    Effect.gen(function* () {
      const { client, root, services } = yield* setup(unanswered)
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      yield* client.callTool({ name: "check", arguments: {} })
      const balance = yield* AllowanceStore.status.pipe(Effect.provide(services))
      yield* AllowanceStore.configure({ expected: balance, unpriced: "warn" }).pipe(Effect.provide(services))
      yield* TempRepo.write({ root, file: "a.ts", content: "export const changed = true" })
      const drifted = yield* client.callTool({
        name: "reflect",
        arguments: { insight: "Use JSDoc for type documentation." }
      })
      assert.deepEqual(drifted.structuredContent, {
        outcome: { _tag: "Skipped" },
        warning: `${unpricedWarning} ${unchecked("a.ts")}`
      })
    })
  )

  it.effect("distinguishes an unanswered reflection from a decision to skip", () =>
    Effect.gen(function* () {
      const { client, root, services } = yield* setup(unanswered)
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(services))
      const result = yield* client.callTool({
        name: "reflect",
        arguments: { insight: "Use JSDoc for type documentation." }
      })
      assert.deepEqual(result.structuredContent, { outcome: { _tag: "Skipped" } })
      const balance = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.strictEqual(balance.spend.unpricedRequests, 1)
      yield* AllowanceStore.configure({ expected: balance, unpriced: "warn" }).pipe(Effect.provide(services))
      const warned = yield* client.callTool({
        name: "reflect",
        arguments: { insight: "Use JSDoc for type documentation." }
      })
      assert.deepEqual(warned.structuredContent, { outcome: { _tag: "Skipped" }, warning: unpricedWarning })
    })
  )

  it.effect("requires only the evolution argument on the evolve tool", () =>
    Effect.gen(function* () {
      const { client } = yield* setup()
      const { tools } = yield* client.listTools()
      const { inputSchema } = Option.getOrThrow(Array.findFirst(tools, (tool) => tool.name === "evolve"))
      assert.strictEqual(inputSchema.type, "object")
      assert.deepEqual<unknown>(inputSchema.required, ["evolution"])
      assert.hasAllKeys(inputSchema.properties, ["evolution", "expected", "dismissals"])
    })
  )

  it.effect("evolves a metatrait and checks it only against selected trait definitions", () =>
    Effect.gen(function* () {
      const { root, client, services } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"include":["**/*.md"]}'
      })
      yield* TempRepo.write({ root, file: "notes.md", content: "Check this." })
      yield* TempRepo.write({
        root,
        file: "more.traits/guide.md",
        content: "---\nname: guide\npurpose: Check this.\n---\n"
      })
      const created = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            after: [
              {
                directory: "traits",
                trait: {
                  name: "specific",
                  path: ["**/*traits/*.md"],
                  content: "Check this[.]",
                  assertion: "Give a specific example.",
                  purpose: "Make guidance actionable."
                }
              }
            ],
            reason: "Check examples in trait definitions."
          }
        }
      })
      assert.deepEqual(created.structuredContent, { before: [], after: ["traits/specific.md"] })
      const interrupted = yield* client.callTool({ name: "check", arguments: {} })
      const reply = yield* pipe(interrupted.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isDefined(reply.prompt)
      assert.isUndefined(reply.report)
      yield* TestDatabase.seedDistinctComparisons.pipe(Effect.provide(TempRepo.layer(root)), Effect.provide(services))
      const checked = yield* client.callTool({ name: "check", arguments: {} })
      assert.isFalse(checked.isError === true)
      const inspected = yield* client.callTool({ name: "inspect", arguments: { trait: "traits/specific.md" } })
      const { snapshot } = yield* pipe(inspected.structuredContent, S.decodeUnknownEffect(Mcp.Inspect.InspectResult))
      assert.isDefined(snapshot)
      assert.deepEqual<unknown>(snapshot.checkContext.traits[0]?.content.path, ["**/*traits/*.md"])
      assert.deepEqual<unknown>(snapshot.excluded, [
        { path: "notes.md", trait: "traits/specific.md", by: "path" },
        { path: "traits/specific.md", trait: "traits/specific.md", by: "content" }
      ])
      assert.deepEqual(
        Array.map(snapshot.report.incomplete, (entry) => entry.path),
        ["more.traits/guide.md", "traits/example.md"]
      )
    })
  )

  it.effect("keeps retained paths and places new traits beside the first input across directories", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({ root, file: "src/traits/check.md", content: "---\nname: check\npurpose: Check.\n---\n" })
      const result = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            reason: "Combine shared requirements.",
            before: ["src/traits/check.md", "traits/example.md"],
            after: [
              { trait: { name: "example", purpose: "Combined." } },
              { trait: { name: "detail", purpose: "Specific." } }
            ]
          }
        }
      })
      assert.deepEqual(result.structuredContent, {
        before: ["src/traits/check.md", "traits/example.md"],
        after: ["traits/example.md", "src/traits/detail.md"]
      })
      const retained = yield* fs.readFileString(path.join(root, "traits/example.md"))
      assert.notInclude(retained, "revision:")
      assert.notInclude(retained, "assertion:")
      const detail = yield* fs.readFileString(path.join(root, "src/traits/detail.md"))
      assert.notInclude(detail, "parents:")
      assert.notInclude(detail, "example")
    })
  )

  it.effect("edits only the selected file when two definitions share a name", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      const original = path.join(root, "traits/example.md")
      const text = yield* fs.readFileString(original)
      const created = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            after: [{ directory: "local.traits", trait: { name: "example", purpose: "Local." } }],
            reason: "Add local guidance."
          }
        }
      })
      const local = "local.traits/example.md"
      assert.deepEqual(created.structuredContent, { before: [], after: [local] })
      const replacement = { trait: { name: "example", purpose: "Revised." } }
      const ambiguous = yield* client.callTool({
        name: "evolve",
        arguments: { evolution: { before: ["traits/example.md", local], after: [replacement], reason: "Merge." } }
      })
      assert.isTrue(ambiguous.isError)
      const edited = yield* client.callTool({
        name: "evolve",
        arguments: { evolution: { before: [local], after: [replacement], reason: "Revise local guidance." } }
      })
      assert.deepEqual(edited.structuredContent, { before: [local], after: [local] })
      const updated = yield* fs.readFileString(path.join(root, local))
      assert.include(updated, "Revised.")
      const unchanged = yield* fs.readFileString(original)
      assert.strictEqual(unchanged, text)
    })
  )

  it.effect("splits and recombines named traits, preserving the retained path and Markdown body", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, readJournal } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* commit(root)
      const journal = path.join(root, Journal.filename)
      const split = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            reason: "Separate the checks.",
            before: ["traits/example.md"],
            after: [
              { trait: { name: "example", purpose: "First." } },
              { trait: { name: "second", purpose: "Second.", body: "## Examples\n\nExample." } }
            ]
          }
        }
      })
      assert.deepEqual(split.structuredContent, {
        before: ["traits/example.md"],
        after: ["traits/example.md", "traits/second.md"]
      })
      const second = yield* fs.readFileString(path.join(root, "traits/second.md"))
      assert.notInclude(second, "parents:")
      assert.include(second, "## Examples\n\nExample.")
      const initial = yield* fs.readFileString(journal)
      const combined = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            reason: "Recombine the checks.",
            before: ["traits/second.md", "traits/example.md"],
            after: [{ trait: { name: "combined", purpose: "Both.", assertion: "Check both." } }]
          }
        }
      })
      assert.deepEqual(combined.structuredContent, {
        before: ["traits/second.md", "traits/example.md"],
        after: ["traits/combined.md"]
      })
      const files = yield* fs.readDirectory(path.join(root, "traits"))
      assert.deepEqual(files, ["combined.md"])
      const text = yield* fs.readFileString(path.join(root, "traits/combined.md"))
      assert.notInclude(text, "parents:")
      const history = yield* fs.readFileString(journal)
      assert.isTrue(String.startsWith(history, initial))
      assert.include(history, "traits/example.md")
      assert.include(history, "traits/combined.md")
      const { versions, evolutions } = yield* readJournal
      const entries = Array.fromIterable(evolutions.values())
      assert.deepEqual(
        Array.map(entries, (entry) => entry.reason),
        ["Separate the checks.", "Recombine the checks."]
      )
      assert.strictEqual(HashMap.size(versions), 4)
      assert.strictEqual(HashMap.getUnsafe(versions, entries[0]!.after[1]!), second)
      assert.deepEqual(entries[1]?.before, Array.reverse(entries[0]!.after))
      yield* commit(root)
      const decoded = yield* readJournal
      assert.deepEqual(Lineage.parents(decoded, entries[1]!.after[0]!), entries[0]!.after)
      assert.deepEqual(Lineage.children(decoded, entries[0]!.before[0]!), entries[0]!.after)
      const removed = yield* client.callTool({
        name: "evolve",
        arguments: { evolution: { before: ["traits/combined.md"], reason: "Remove obsolete check." } }
      })
      assert.deepEqual(removed.structuredContent, { before: ["traits/combined.md"], after: [] })
      const updated = yield* readJournal
      const deletion = Array.fromIterable(updated.evolutions.values())[2]!
      assert.deepEqual(deletion.before, entries[1]!.after)
      const head = yield* ChildProcess.make("git", ["-C", root, "rev-parse", "HEAD"]).pipe(
        ProcessUtil.run,
        ProcessUtil.checked
      )
      assert.strictEqual(deletion.gitHead, String.trim(head))
      assert.notStrictEqual(deletion.gitHead, entries[1]?.gitHead)
    })
  )

  it.effect("preserves each intermediate definition and reason through a squash merge", () =>
    Effect.gen(function* () {
      const { root, client, readJournal } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* commit(root)
      const git = (...args: Array<string>) =>
        ChildProcess.make("git", ["-C", root, ...args]).pipe(ProcessUtil.run, ProcessUtil.checked)
      yield* git("switch", "-c", "revisions")
      for (const purpose of ["Second.", "Third.", "Fourth."]) {
        const result = yield* client.callTool({
          name: "evolve",
          arguments: {
            evolution: {
              before: ["traits/example.md"],
              after: [{ trait: { name: "example", purpose } }],
              reason: purpose
            }
          }
        })
        assert.isNotTrue(result.isError)
        yield* commit(root)
      }
      yield* git("switch", "-")
      yield* git("merge", "--squash", "revisions")
      yield* commit(root)
      yield* git("branch", "-D", "revisions")
      const lineage = yield* readJournal
      const { versions, evolutions } = lineage
      const entries = Array.fromIterable(evolutions.values())
      assert.lengthOf(entries, 3)
      assert.strictEqual(HashMap.size(versions), 4)
      assert.deepEqual(entries[2]?.before, entries[1]?.after)
      assert.deepEqual(entries[1]?.before, entries[0]?.after)
      assert.include(HashMap.getUnsafe(versions, entries[2]!.before[0]!), "Third.")
      assert.deepEqual(Lineage.parents(lineage, entries[2]!.after[0]!), entries[2]!.before)
      assert.deepEqual(Lineage.children(lineage, entries[0]!.before[0]!), entries[0]!.after)
      assert.deepEqual(
        Array.map(entries, (entry) => entry.reason),
        ["Second.", "Third.", "Fourth."]
      )
    })
  )

  it.effect("rejects ambiguous edits and rolls back ignored replacements without losing originals", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"disable":["traits/hidden.md"]}'
      })
      const file = path.join(root, "traits/example.md")
      const original = yield* fs.readFileString(file)
      for (const [before, names] of [
        [["missing"], ["new"]],
        [["traits/example.md", "traits/example.md"], []],
        [[], ["example"]],
        [["traits/example.md"], ["new", "new"]],
        [["traits/example.md"], ["new", "hidden"]]
      ] as const) {
        const result = yield* client.callTool({
          name: "evolve",
          arguments: {
            evolution: {
              reason: "Replace.",
              ...(Array.isReadonlyArrayNonEmpty(before) && { before }),
              ...(Array.isReadonlyArrayNonEmpty(names) && {
                after: Array.map(names, (name) => ({ trait: { name, purpose: "Replacement." } }))
              })
            }
          }
        })
        assert.isTrue(result.isError)
        const restored = yield* fs.readFileString(file)
        assert.strictEqual(restored, original)
        const files = yield* fs.readDirectory(path.dirname(file))
        assert.deepEqual(files, ["example.md"])
      }
    })
  )

  it.effect("restores trait files when journal publication fails", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({ root, file: "traits.journal", content: "broken" })
      const file = path.join(root, "traits/example.md")
      const original = yield* fs.readFileString(file)
      const result = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            before: ["traits/example.md"],
            after: [{ trait: { name: "new", purpose: "New." } }],
            reason: "Rename."
          }
        }
      })
      assert.isTrue(result.isError)
      const restored = yield* fs.readFileString(file)
      const history = yield* fs.readFileString(path.join(root, "traits.journal"))
      const files = yield* fs.readDirectory(path.dirname(file))
      assert.strictEqual(restored, original)
      assert.strictEqual(history, "broken")
      assert.deepEqual(files, ["example.md"])
    })
  )

  it.effect("rejects overlapping proposals and protects every approved input from intervening edits", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"elicitation":"client"}'
      })
      const second = "traits/second.md"
      const text = "---\nname: second\npurpose: Example.\n---\n"
      yield* TempRepo.write({ root, file: second, content: text })
      const before = ["traits/example.md", second]
      const merge = { before, after: [{ trait: { name: "example", purpose: "Merged." } }], reason: "Merge." }
      const propose = (changes: ReadonlyArray<unknown>) =>
        client.callTool({ name: "proposeTraits", arguments: { changes } })
      for (const other of [
        { before: [second], reason: "Remove." },
        { after: [{ directory: "traits", trait: { name: "example", purpose: "Conflict." } }], reason: "Add." }
      ]) {
        const rejected = yield* propose([merge, other])
        assert.isTrue(rejected.isError)
      }
      const { structuredContent } = yield* propose([merge])
      const { status } = yield* pipe(
        structuredContent,
        S.decodeUnknownEffect(Mcp.ProposeTraits.ProposeTraits.successSchema)
      )
      if (status._tag !== "Review") {
        return assert.fail("Expected delegated review")
      }
      const adoption = status.proposals[0]?.adoptions.Adopt
      if (adoption === undefined) {
        return assert.fail("Missing adoption")
      }
      assert.lengthOf(adoption.expected ?? [], 2)
      const edited = String.replace(text, "purpose:", "path: '*.ts'\npurpose:")
      yield* TempRepo.write({ root, file: second, content: edited })
      const stale = yield* client.callTool({ name: "evolve", arguments: adoption })
      assert.isTrue(stale.isError)
      const current = yield* fs.readFileString(path.join(root, second))
      assert.strictEqual(current, edited)
      yield* TempRepo.write({ root, file: second, content: text })
      const saved = yield* client.callTool({ name: "evolve", arguments: adoption })
      assert.deepEqual(saved.structuredContent, { before, after: ["traits/example.md"] })
    })
  )

  it.effect("keeps the agent's selected collection through adoption and save without changing the path filter", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({
        root,
        file: "style.traits/layout.md",
        content: "---\nname: layout\npurpose: Clarity.\n---\n"
      })
      const candidate = {
        directory: "style.traits",
        trait: { name: "spacing", path: "**/*.ts", purpose: "Readability." }
      }
      const changes = yield* pipe(
        [{ after: [candidate], reason: candidate.trait.purpose }],
        S.decodeEffect(S.Array(EvolveInput))
      )
      const proposal = yield* proposals(changes).pipe(
        Effect.flatMap(Mcp.TraitAdoption.propose),
        Effect.provide(
          formClient((request) => {
            assert.match(request.message, /Save in: style\.traits\/$/u)
            return Effect.succeed(
              McpSchema.ElicitAcceptResult.make({
                action: "accept",
                content: { proposal1: true }
              })
            )
          })
        ),
        Effect.provideService(GitRoot, { root, main: undefined })
      )
      const evolution = proposal.status._tag === "Approved" ? proposal.status.adoptions[0]?.evolution : undefined
      if (evolution === undefined) {
        return assert.fail("Expected approval")
      }
      const saved = yield* client.callTool({ name: "evolve", arguments: { evolution } })
      assert.deepEqual(saved.structuredContent, { before: [], after: ["style.traits/spacing.md"] })
      const text = yield* fs.readFileString(path.join(root, "style.traits/spacing.md"))
      assert.include(text, "**/*.ts")
      assert.notInclude(text, "directory:")
    })
  )

  it.effect("proposes a project collection without creating it until adoption", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({ root, file: "std.traits/style.md", content: "---\nname: style\npurpose: Style.\n---\n" })
      const folder = path.join(root, "project.traits")
      const candidate = { directory: "project.traits", trait: { name: "accounting", purpose: "Preserve charges." } }
      const changes = yield* pipe(
        [{ after: [candidate], reason: candidate.trait.purpose }],
        S.decodeEffect(S.Array(EvolveInput))
      )
      const proposal = yield* proposals(changes).pipe(
        Effect.flatMap(Mcp.TraitAdoption.propose),
        Effect.provide(
          formClient((request) => {
            assert.match(request.message, /Save in: project\.traits\/ \(create\)$/u)
            return Effect.succeed(
              McpSchema.ElicitAcceptResult.make({
                action: "accept",
                content: { proposal1: true }
              })
            )
          })
        ),
        Effect.provideService(GitRoot, { root, main: undefined })
      )
      const before = yield* fs.exists(folder)
      assert.isFalse(before)
      const evolution = proposal.status._tag === "Approved" ? proposal.status.adoptions[0]?.evolution : undefined
      if (evolution === undefined) {
        return assert.fail("Expected approval")
      }
      const saved = yield* client.callTool({ name: "evolve", arguments: { evolution } })
      assert.deepEqual(saved.structuredContent, { before: [], after: ["project.traits/accounting.md"] })
      const next = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            after: [
              { directory: "project.traits", trait: { name: "billing", purpose: "Billing." } },
              { directory: "std.traits", trait: { name: "general", purpose: "Portable." } }
            ],
            reason: "Add traits."
          }
        }
      })
      assert.deepEqual(next.structuredContent, {
        before: [],
        after: ["project.traits/billing.md", "std.traits/general.md"]
      })
    })
  )

  it.effect("rejects symlink parents and rolls back new disabled collections", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"disable":["ignored.traits","traits/ignored"]}'
      })
      const outside = yield* fs.makeTempDirectoryScoped()
      yield* fs.symlink(outside, path.join(root, "linked"))
      for (const directory of [
        "linked/project.traits",
        "ignored.traits",
        ".git/project.traits",
        "traits/ignored/nested"
      ]) {
        const result = yield* client.callTool({
          name: "evolve",
          arguments: {
            evolution: {
              after: [{ directory, trait: { name: "new", purpose: "New." } }],
              reason: "Create."
            }
          }
        })
        assert.isTrue(result.isError)
        const exists = yield* fs.exists(path.join(root, directory))
        assert.isFalse(exists)
      }
      const parentExists = yield* fs.exists(path.join(root, "traits/ignored"))
      assert.isFalse(parentExists)
    })
  )

  it.effect("honors explicit placement independently of path filters and journals moves", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, readJournal } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      yield* TempRepo.write({
        root,
        file: "pkg/local.traits/style.md",
        content: "---\nname: style\npurpose: Style.\n---\n"
      })
      yield* TempRepo.write({
        root,
        file: "pkg/sub/team.traits/example.md",
        content: "---\nname: deep\npurpose: Team.\n---\n"
      })
      const saved = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            reason: "Create.",
            after: [
              { directory: "traits", trait: { name: "global", purpose: "Shared." } },
              { directory: "pkg/local.traits", trait: { name: "local", path: "pkg/sub/**/*.ts", purpose: "Local." } },
              {
                directory: "pkg/sub/team.traits",
                trait: { name: "nested", path: "pkg/sub/**/*.ts", purpose: "Nested." }
              },
              { directory: "traits", trait: { name: "short", purpose: "Brief." } }
            ]
          }
        }
      })
      assert.deepEqual(saved.structuredContent, {
        before: [],
        after: ["traits/global.md", "pkg/local.traits/local.md", "pkg/sub/team.traits/nested.md", "traits/short.md"]
      })
      const move = (directory: string) =>
        client.callTool({
          name: "evolve",
          arguments: {
            evolution: {
              before: ["traits/global.md"],
              reason: "Move.",
              after: [{ directory, trait: { name: "global", purpose: "Shared." } }]
            }
          }
        })
      const rejected = yield* move("pkg")
      assert.isTrue(rejected.isError)
      const moved = yield* move("pkg/local.traits")
      assert.deepEqual(moved.structuredContent, {
        before: ["traits/global.md"],
        after: ["pkg/local.traits/global.md"]
      })
      const exists = yield* fs.exists(path.join(root, "traits/global.md"))
      assert.isFalse(exists)
      const { evolutions } = yield* readJournal
      const entries = Array.fromIterable(evolutions.values())
      assert.strictEqual(entries[1]?.before[0]?.path, "traits/global.md")
      assert.strictEqual(entries[1]?.after[0]?.path, "pkg/local.traits/global.md")
    })
  )

  it.effect("requires an explicit destination even with one collection and accepts the root", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, readJournal } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      const missing = yield* client.callTool({
        name: "evolve",
        arguments: { evolution: { reason: "Create.", after: [{ trait: { name: "new", purpose: "Guidance." } }] } }
      })
      assert.isTrue(missing.isError)
      const created = yield* client.callTool({
        name: "evolve",
        arguments: {
          evolution: {
            reason: "Create.",
            after: [{ directory: "traits", trait: { name: "new", purpose: "Guidance." } }]
          }
        }
      })
      assert.deepEqual(created.structuredContent, { before: [], after: ["traits/new.md"] })
      const removed = yield* client.callTool({
        name: "evolve",
        arguments: { evolution: { reason: "Remove.", before: ["traits/new.md"] } }
      })
      assert.deepEqual(removed.structuredContent, { before: ["traits/new.md"], after: [] })
      const exists = yield* fs.exists(path.join(root, "traits/new.md"))
      assert.isFalse(exists)
      const { versions, evolutions } = yield* readJournal
      const entries = Array.fromIterable(evolutions.values())
      assert.strictEqual(HashMap.size(versions), 1)
      assert.deepEqual(entries[0]?.before, [])
      assert.isUndefined(entries[0]?.gitHead)
      assert.deepEqual(entries[1]?.before, entries[0]?.after)
      assert.deepEqual(entries[1]?.after, [])
    })
  )

  it.effect("leaves funding prompts to the parent of a nested session", () =>
    Effect.gen(function* () {
      const { requestFunding, resume } = yield* promptSession.pipe(
        Effect.provideService(TraitsSession.TraitsSession, { id: "parent-run", nested: true })
      )
      const client = formClient(() => Effect.die("Unexpected funding prompt"))
      const blocked = yield* requestFunding.pipe(Effect.provide(client))
      assert.strictEqual(blocked._tag, "Exhausted")
      const status = yield* resume.pipe(Effect.provide(client))
      assert.strictEqual(status._tag, "Inherited")
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("allows funded nested checks but leaves resumption to the parent", () =>
    Effect.gen(function* () {
      const session = yield* promptSession.pipe(
        Effect.provideService(TraitsSession.TraitsSession, { id: "parent-run", nested: true })
      )
      const client = formClient(() => Effect.die("Unexpected funding prompt"))
      const funded = yield* session.requestFunding.pipe(Effect.provide(client))
      assert.strictEqual(funded._tag, "Available")
      const result = yield* session.resume.pipe(Effect.provide(client))
      assert.strictEqual(result._tag, "Inherited")
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(100))))
  )

  it.effect("serializes explicit resumption and automatic funding checks", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = formClient(() => {
        prompts++
        return Effect.yieldNow.pipe(
          Effect.as(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } }))
        )
      })
      const session = yield* promptSession
      const [result] = yield* Effect.all([session.resume, session.requestFunding], { concurrency: "unbounded" }).pipe(
        Effect.provide(client)
      )
      assert.strictEqual(result._tag, "Available")
      assert.strictEqual(prompts, 1)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("prompts once for concurrent checks and respects a declined top-off across server restarts", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = formClient(() =>
        Effect.gen(function* () {
          prompts++
          yield* Effect.yieldNow
          return prompts === 2
            ? McpSchema.ElicitDeclineResult.make({ action: "decline" })
            : McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } })
        })
      )
      const checks = (success: Effect.Success<typeof promptSession>) =>
        success.requestFunding.pipe(
          Effect.map((outcome) => outcome._tag === "Available"),
          Effect.replicateEffect(2, { concurrency: "unbounded" }),
          Effect.provide(client)
        )
      const session = yield* promptSession
      const call = checks(session)
      const initial = yield* call
      assert.deepEqual(initial, [true, true])
      assert.strictEqual(prompts, 1)
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(1_000_000), output: TokenCount.make(0) },
        cost: Money.Usd.make(1),
        unpricedRequests: 0
      })
      const declined = yield* call
      assert.deepEqual(declined, [false, false])
      assert.strictEqual(prompts, 2)
      const repeated = yield* call
      assert.deepEqual(repeated, [false, false])
      assert.strictEqual(prompts, 2)
      const restarted = yield* promptSession
      const hidden = yield* checks(restarted)
      assert.deepEqual(hidden, [false, false])
      assert.strictEqual(prompts, 2)
      yield* restarted.resume.pipe(Effect.provide(client))
      const resumed = yield* checks(restarted)
      assert.deepEqual(resumed, [true, true])
      assert.strictEqual(prompts, 3)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.limit, 2)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("only resumes automatic prompts after an explicit request succeeds", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = formClient(() => {
        prompts++
        return Effect.succeed(
          prompts <= 2
            ? McpSchema.ElicitDeclineResult.make({ action: "decline" })
            : McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } })
        )
      })
      const { requestFunding, resume } = yield* promptSession
      const check = requestFunding.pipe(Effect.provide(client))
      const initial = yield* check
      assert.strictEqual(initial._tag, "Declined")
      const declined = yield* resume.pipe(Effect.provide(client))
      assert.strictEqual(declined._tag, "Declined")
      const paused = yield* check
      assert.strictEqual(paused._tag, "Exhausted")
      assert.strictEqual(prompts, 2)

      const approved = yield* resume.pipe(
        Effect.provide(
          formClient(() =>
            Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } }))
          )
        )
      )
      assert.strictEqual(approved._tag, "Available")
      yield* check
      assert.strictEqual(prompts, 2)
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(1_000_000), output: TokenCount.make(0) },
        cost: Money.Usd.make(1),
        unpricedRequests: 0
      })
      yield* check
      assert.strictEqual(prompts, 3)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.limit, 2)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  for (const [custom, expected] of [
    [Money.Usd.make(0), "Exhausted"],
    [Money.Usd.make(0.25), "Available"],
    [Money.Unlimited, "Available"]
  ] as const) {
    it.effect(`accepts ${custom} as a custom initial budget`, () =>
      Effect.gen(function* () {
        const client = formClient((request) =>
          Effect.succeed(
            McpSchema.ElicitAcceptResult.make({
              action: "accept",
              content:
                "requestedSchema" in request && "custom" in request.requestedSchema.properties
                  ? { custom }
                  : { amount: "Custom" }
            })
          )
        )
        const session = yield* promptSession
        const result = yield* session.resume.pipe(Effect.provide(client))
        assert.strictEqual(result._tag, expected)
        const balance = yield* AllowanceStore.status
        assert.strictEqual(balance.limit, custom)
        assert.strictEqual(balance.available, balance.limit)
      }).pipe(Effect.provide(TempAllowance.layer()))
    )
  }

  it.effect("blocks automatic requests without prompting when a provider omitted its price", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(42), output: TokenCount.make(1) },
        cost: Money.Usd.make(0),
        unpricedRequests: 1
      })
      const session = yield* promptSession
      const automatic = yield* Effect.flip(session.requestFunding)
      if (automatic._tag !== "AllowanceError") {
        return assert.fail("Expected an allowance error")
      }
      assert.strictEqual(automatic.reason._tag, "Unpriced")
    }).pipe(Effect.provide([TempAllowance.layer(Money.Usd.make(1)), formClient(() => Effect.die("Unexpected prompt"))]))
  )

  it.effect("saves a custom amount and an explicit policy together", () =>
    Effect.gen(function* () {
      const session = yield* promptSession
      yield* session.resume.pipe(
        Effect.provide(
          formClient((request) =>
            Effect.succeed(
              McpSchema.ElicitAcceptResult.make({
                action: "accept",
                content:
                  "requestedSchema" in request && "custom" in request.requestedSchema.properties
                    ? { custom: 1.25 }
                    : { amount: "Custom", unpriced: "warn" }
              })
            )
          )
        )
      )
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.unpriced, "warn")
      assert.strictEqual(balance.limit, 1.25)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("uses an explicit native policy selection without changing the weekly allowance", () =>
    Effect.gen(function* () {
      const session = yield* promptSession
      const configured = yield* session.configureUnpriced.pipe(
        Effect.provide(
          formClient((request) => {
            assert.include(request.message, "Actual spending may exceed")
            return Effect.succeed(
              McpSchema.ElicitAcceptResult.make({ action: "accept", content: { unpriced: "warn" } })
            )
          })
        )
      )
      assert.strictEqual(configured._tag, "PolicySet")
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.unpriced, "warn")
      assert.strictEqual(balance.limit, 1)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(1))))
  )

  it.effect("offers the native missing-price form on explicit resume instead of requesting a top-up", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.record(Spend.Spend.make({ requests: 1, unpricedRequests: 1 }))
      const session = yield* promptSession
      const result = yield* session.resume.pipe(
        Effect.provide(
          formClient((request) => {
            assert.include(request.message, "Clear acknowledges")
            return Effect.succeed(
              McpSchema.ElicitAcceptResult.make({ action: "accept", content: { unpriced: "clear" } })
            )
          })
        )
      )
      assert.deepEqual(
        result,
        Mcp.AllowancePrompts.AllowanceOutcome.cases.UnpricedCleared.make({ count: 1, warning: unpricedWarning })
      )
      yield* AllowanceStore.assertAvailable
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.unpriced, "block")
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(1))))
  )

  it.effect("requires a fresh policy question and returns a warning even on clean MCP checks", () =>
    Effect.gen(function* () {
      const { root, services, client } = yield* setup()
      yield* TempRepo.write({
        root,
        file: "traits.json",
        content: '{"models":{"decision":"openai/gpt"},"elicitation":"client","include":["*.md"]}'
      })
      yield* AllowanceStore.set(undefined, Money.Usd.make(1)).pipe(Effect.provide(services))
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(1), output: TokenCount.make(0) },
        cost: Money.Usd.make(0),
        unpricedRequests: 1
      }).pipe(Effect.provide(services))
      const ask = Effect.fnUntraced(function* (args: { readonly configureUnpriced?: true } = {}) {
        const question = yield* client.callTool({ name: "setAllowance", arguments: args })
        const { status } = yield* pipe(
          question.structuredContent,
          S.decodeUnknownEffect(Mcp.SetAllowance.SetAllowance.successSchema)
        )
        if (status._tag !== "InputRequired") {
          return yield* Effect.die("Expected a delegated policy prompt")
        }
        assert.include(status.instructions, "Actual spending may exceed")
        return status.requestId
      })
      const answer = (requestId: string, prompt: typeof Mcp.AllowancePrompts.PromptAnswer.Encoded) =>
        client.callTool({ name: "setAllowance", arguments: { answer: { requestId, prompt } } })
      const wrong = yield* ask()
      const rejected = yield* answer(wrong, { _tag: "Amount", choice: { _tag: "Fund", value: 25 } })
      assert.isTrue(rejected.isError)
      const cancelled = yield* ask()
      yield* answer(cancelled, { _tag: "Unpriced", choice: { _tag: "Cancel" } })
      const unchanged = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.strictEqual(unchanged.unpriced, "block")
      assert.strictEqual(unchanged.limit, 1)
      const stale = yield* ask()
      yield* AllowanceStore.set(unchanged.limit, Money.Usd.make(2)).pipe(Effect.provide(services))
      const changed = yield* answer(stale, { _tag: "Unpriced", choice: { _tag: "Policy", unpriced: "warn" } })
      assert.isTrue(changed.isError)
      const clear = yield* ask()
      yield* AllowanceStore.record(Spend.Spend.make({ requests: 1, unpricedRequests: 1 })).pipe(
        Effect.provide(services)
      )
      const cleared = yield* answer(clear, { _tag: "Unpriced", choice: { _tag: "Clear" } })
      assert.deepEqual(cleared.structuredContent, {
        status: Mcp.AllowancePrompts.AllowanceOutcome.cases.UnpricedCleared.make({
          count: 1,
          warning: unpricedWarning
        })
      })
      const blocked = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.isTrue(blocked.blockedByPrice)
      const repeated = yield* answer(clear, { _tag: "Unpriced", choice: { _tag: "Clear" } })
      assert.isTrue(repeated.isError)
      const id = yield* ask({ configureUnpriced: true })
      const enabled = yield* answer(id, { _tag: "Unpriced", choice: { _tag: "Policy", unpriced: "warn" } })
      assert.deepEqual(enabled.structuredContent, {
        status: Mcp.AllowancePrompts.AllowanceOutcome.cases.PolicySet.make({ unpriced: "warn" })
      })
      const replay = yield* answer(id, { _tag: "Unpriced", choice: { _tag: "Policy", unpriced: "block" } })
      assert.isTrue(replay.isError)
      const { tools } = yield* client.listTools()
      assert.include(
        Array.map(tools, (tool) => tool.name),
        "reflect"
      )
      const result = yield* client.callTool({ name: "check", arguments: {} })
      assert.deepEqual(result.structuredContent, { warning: unpricedWarning })
    })
  )

  it.effect("offers -1 when topping up and stops prompting after selection", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = formClient((request) => {
        prompts++
        // oxlint-disable-next-line effecttsgo/global-json -- A synchronous assertion inside the elicitation handler.
        assert.include(JSON.stringify("requestedSchema" in request && request.requestedSchema), "-1")
        return Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "-1" } }))
      })
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(100), output: TokenCount.make(0) },
        cost: Money.Usd.make(100),
        unpricedRequests: 0
      })
      const { requestFunding } = yield* promptSession
      const check = requestFunding.pipe(Effect.provide(client))
      yield* check
      yield* check
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.limit, -1)
      assert.strictEqual(prompts, 1)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(100))))
  )

  it.effect("rejects a top-off that would overflow the weekly limit", () =>
    Effect.gen(function* () {
      const client = formClient(() =>
        Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } }))
      )
      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(1), output: TokenCount.make(0) },
        cost: Money.Usd.make(9_007_199),
        unpricedRequests: 0
      })
      const { resume } = yield* promptSession
      const error = yield* resume.pipe(Effect.provide(client), Effect.flip)
      assert.instanceOf(error, AllowanceError)
      assert.strictEqual(error.reason._tag, "TooLarge")
      assert.strictEqual(Runtime.getErrorExitCode(error), 3)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.limit, 9_007_199)
    }).pipe(Effect.provide(TempAllowance.layer(Money.Usd.make(9_007_199))))
  )

  it.effect("reports available when another worktree funds a prompt before the user declines", () =>
    Effect.gen(function* () {
      const context = yield* Effect.context<Database>()
      const client = formClient(() =>
        AllowanceStore.set(undefined, Money.Usd.make(500)).pipe(
          Effect.provide(context),
          Effect.orDie,
          Effect.as(McpSchema.ElicitDeclineResult.make({ action: "decline" }))
        )
      )
      const session = yield* promptSession
      const result = yield* session.resume.pipe(Effect.provide(client))
      assert.strictEqual(result._tag, "Available")
      const state = yield* session.availability
      assert.strictEqual(state, "active")
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("keeps a limit set elsewhere while the initial prompt is open", () =>
    Effect.gen(function* () {
      const context = yield* Effect.context<Database>()
      const client = formClient(() =>
        AllowanceStore.set(undefined, Money.Usd.make(500)).pipe(
          Effect.provide(context),
          Effect.orDie,
          Effect.as(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } }))
        )
      )
      const { requestFunding } = yield* promptSession
      yield* requestFunding.pipe(Effect.provide(client))
      const saved = yield* AllowanceStore.status
      assert.strictEqual(saved.limit, 500)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("retries an unfunded check after native approval and publishes only the final pass", () =>
    Effect.gen(function* () {
      const { root, services } = yield* setup()
      yield* TempRepo.write({ root, file: "traits.json", content: '{"models":{"decision":"openai/gpt"}}' })
      const findings = yield* Findings.Findings
      const messages: Array<string> = []
      const client = formClient((request) => {
        // The unfunded pass must not replace the last published result while the form is open.
        assert.strictEqual(
          findings.snapshot()?.report.incomplete[0]?.check.reason._tag,
          Array.isReadonlyArrayEmpty(messages) ? undefined : "InvalidResponseError"
        )
        messages.push(request.message)
        return Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1" } }))
      })
      const handlers = Mcp.Check.layer.pipe(Layer.provide(Mcp.AllowancePrompts.layer))
      yield* Effect.gen(function* () {
        const toolkit = yield* Mcp.Check.toolkit
        const run = toolkit.handle("check", {}).pipe(Effect.flatMap(Stream.runCollect))
        for (const limit of [1, 2]) {
          const replies = yield* run
          assert.lengthOf(replies, 1)
          assert.isFalse(replies[0]?.isFailure)
          assert.strictEqual(findings.snapshot()?.report.incomplete[0]?.check.reason._tag, "InvalidResponseError")
          const balance = yield* AllowanceStore.status
          assert.strictEqual(balance.limit, limit)
          if (limit === 1) {
            yield* AllowanceStore.record(Spend.Spend.make({ requests: 1, cost: Money.Usd.make(1) }))
          }
        }
      }).pipe(Effect.provide([handlers, client]), Effect.provide(services))
      assert.lengthOf(messages, 2)
      assert.include(messages[0], "Run trait checks?")
      assert.include(messages[1], "Raise the weekly decision model allowance?")
    }).pipe(Effect.provide(Findings.layer))
  )

  it.effect("respects an initial decline across calls and resumes when funded elsewhere", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = formClient(() => {
        prompts++
        return Effect.succeed(McpSchema.ElicitDeclineResult.make({ action: "decline" }))
      })
      const { requestFunding } = yield* promptSession
      const check = requestFunding.pipe(Effect.provide(client))
      const first = yield* check
      const second = yield* check
      assert.strictEqual(first._tag, "Declined")
      assert.strictEqual(second._tag, "Exhausted")
      yield* AllowanceStore.set(undefined, Money.Usd.make(500))
      yield* check
      assert.strictEqual(prompts, 1)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("leads the instructions with the reflect rule through setup failures and update notices", () =>
    Effect.gen(function* () {
      const { fs, path, root, services } = yield* setup()
      const broken = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.include(broken, "Traits cannot check files until its setup is fixed.")
      assert.include(broken, path.join(root, "traits.json"))

      yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
      const working = yield* Mcp.instructions.pipe(Effect.provide(services))
      assert.notInclude(working, "Traits cannot check files")
      assert.include(working, "Never treat a recommendation as approval")
      assert.include(working, "call evolve with the reason, then check")
      let lookups = 0
      const registry = Registry.layer(() => {
        lookups++
        return Response.json({ version: "999.0.0" })
      })
      const [notice, outdated] = yield* Effect.all([UpdateNotice.UpdateNotice, Mcp.instructions], {
        concurrency: 1
      }).pipe(Effect.provide(UpdateNotice.layer.pipe(Layer.provide(registry))), Effect.provide(services))
      assert.strictEqual(lookups, 1)
      assert.include(outdated, Option.getOrThrow(notice))
      assert.notInclude(outdated, "Traits cannot check files")
      for (const guidance of [broken, working, outdated]) {
        assert.match(guidance, /^Call reflect first for every user message or review comment when available\.\n/u)
      }
      assert.match(outdated, /^Warning: Traits update available \(.* → 999\.0\.0\)\./mu)
    })
  )

  it.effect("lists the unfunded tools and returns setup failures as tool errors", () =>
    Effect.gen(function* () {
      const { path, root, client } = yield* setup()
      const { tools } = yield* client.listTools()
      assert.deepEqual(
        Array.map(tools, (tool) => tool.name),
        ["check", "inspect", "dismiss", "evolve", "inherit", "proposeTraits", "setAllowance"]
      )

      const unconfigured = yield* client.callTool({ name: "check", arguments: {} })
      assert.isTrue(unconfigured.isError)
      const [message] = unconfigured.content
      assert.include(message?.type === "text" ? message.text : "", path.join(root, "traits.json"))
    })
  )

  it.effect("asks for an allowance before the first paid check and for a top-up once it is spent", () =>
    Effect.gen(function* () {
      const { fs, path, root, services, client } = yield* setup()
      yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
      const unsupported = yield* client.callTool({ name: "check", arguments: {} })
      const { prompt } = yield* pipe(unsupported.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isDefined(prompt)
      assert.include(prompt.instructions, "provider may charge")
      const answer = { requestId: prompt.requestId, prompt: { _tag: "Amount", choice: { _tag: "Fund", value: 1 } } }
      const funded = yield* client.callTool({ name: "setAllowance", arguments: { answer } })
      assert.deepEqual(funded.structuredContent, {
        status: Mcp.AllowancePrompts.AllowanceOutcome.cases.Available.make({})
      })
      const replay = yield* client.callTool({ name: "setAllowance", arguments: { answer } })
      assert.isTrue(replay.isError)
      const resumed = yield* client.callTool({ name: "setAllowance", arguments: {} })
      assert.deepEqual(resumed.structuredContent, {
        status: Mcp.AllowancePrompts.AllowanceOutcome.cases.Available.make({})
      })
      const checked = yield* client.callTool({ name: "check", arguments: {} })
      assert.isNotTrue(checked.isError)
      assert.deepEqual(checked.structuredContent, {
        report: {
          files: [
            {
              path: "a.ts",
              incomplete: [{ trait: "traits/example.md", reason: { _tag: "InvalidResponseError" } }]
            }
          ],
          guidance: {}
        }
      })

      yield* AllowanceStore.record({
        requests: 1,
        tokens: { input: TokenCount.make(1_000_000), output: TokenCount.make(0) },
        cost: Money.Usd.make(1),
        unpricedRequests: 0
      }).pipe(Effect.provide(services))
      const exhausted = yield* client.callTool({ name: "check", arguments: {} })
      const { prompt: increase } = yield* pipe(exhausted.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isDefined(increase)
      assert.include(increase.instructions, "$1.00 USD")
      yield* client.callTool({
        name: "setAllowance",
        arguments: {
          answer: { requestId: increase.requestId, prompt: { _tag: "Amount", choice: { _tag: "Fund", value: 0.5 } } }
        }
      })
      const afterIncrease = yield* AllowanceStore.status.pipe(Effect.provide(services))
      assert.strictEqual(afterIncrease.limit, 1.5)
    })
  )

  it.effect("reports retry timing without exposing the provider response", () =>
    Effect.gen(function* () {
      const { fs, path, root, services, client } = yield* setup(
        Registry.layer(() =>
          Response.json(
            {
              error: {
                message: "private provider detail",
                type: "rate_limit_error",
                code: "rate_limit_exceeded",
                param: null
              }
            },
            { status: 429, headers: { "retry-after": "90" } }
          )
        )
      )
      yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
      yield* AllowanceStore.set(undefined, Money.Usd.make(10)).pipe(Effect.provide(services))
      const result = yield* client.callTool({ name: "check", arguments: {} })
      assert.deepEqual(result.structuredContent, {
        report: {
          files: [
            {
              path: "a.ts",
              incomplete: [{ trait: "traits/example.md", reason: { _tag: "RateLimitError", retryAfterSeconds: 90 } }]
            }
          ],
          guidance: {}
        }
      })
      const { report } = yield* pipe(result.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isDefined(report)
      const reason = report.files[0]?.incomplete?.[0].reason
      assert.isDefined(reason)
      assert.include(IncompleteAssessmentReason.render(reason), "Retry in 90 seconds.")
    })
  )

  it.effect("distinguishes ineligible findings from expired IDs across checks", () =>
    Effect.gen(function* () {
      const findings = yield* Findings.Findings
      const digest = String.repeat("a", 64)
      const checkResult = yield* pipe(
        {
          context: {
            model: "openai/example",
            threshold: [0.45, 0.55],
            traits: [
              {
                pin: { path: "traits/example.md", digest },
                content: { name: "example", purpose: "Example", assertion: "Check.", prelude: "Read first." }
              }
            ]
          },
          files: {
            "a.ts": {
              read: { _tag: "Read", digest },
              traits: {
                "traits/example.md": {
                  _tag: "Assessed",
                  assessment: { segments: [{ scores: TestScores.make(1, 0.1) }] }
                }
              }
            }
          }
        },
        S.decodeEffect(CheckResult)
      )
      const first = (yield* findings.publish(checkResult))?.findings[0]?.verdict
      assert(first?._tag === "Suspicion")
      assert.isFalse(first.metadata.dismissible)
      assert.strictEqual(findings.resolve(first.metadata.id), "NotDismissible")
      const second = (yield* findings.publish(checkResult))?.findings[0]?.verdict
      assert(second?._tag === "Suspicion")
      assert.strictEqual(second.metadata.id, first.metadata.id + 1)
      assert.isUndefined(findings.resolve(first.metadata.id))
      assert.strictEqual(findings.resolve(second.metadata.id), "NotDismissible")
    }).pipe(Effect.provide(Findings.layer))
  )

  const setupDismissals = Effect.gen(function* () {
    const { fs, path, root, client, services } = yield* setup()
    yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
    const markdown = yield* fs.readFileString(path.join(root, "traits/example.md"))
    const trait = yield* Trait.resolve({ path: "traits/example.md", content: markdown })
    const digest = yield* pipe("export {}", Digest.fromJson(S.String))
    const database = Effect.provide(pipe(services, Context.pick(Database)))
    const saved = TestDatabase.assessments.pipe(Effect.map(Array.flatMap((row) => row.assessment.segments)), database)
    const runCheck = client.callTool({ name: "check", arguments: {} })
    const cache = ({
      files,
      applicability = 1,
      conformance = 0.1
    }: {
      readonly files: Array<string>
      readonly applicability?: number
      readonly conformance?: number
    }) =>
      TestDatabase.seed(
        Array.map(files, (path) => ({
          path,
          model: "openai/gpt",
          fileDigest: digest,
          criteriaDigest: trait.pin.digest,
          assessment: { segments: [{ scores: TestScores.make(applicability, conformance) }] }
        }))
      ).pipe(database)
    return { fs, path, root, client, saved, runCheck, cache, database, digest, trait }
  })

  it.effect("inspects a passing snapshot by path, trait and half-open range without new work", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, database, digest, trait } = yield* setupDismissals
      const inspect = Effect.fnUntraced(function* (args: Record<string, unknown>) {
        const result = yield* client.callTool({ name: "inspect", arguments: args })
        assert.isFalse(result.isError === true)
        return yield* pipe(
          result.structuredContent,
          S.decodeUnknownEffect(Mcp.Inspect.InspectResult),
          Effect.map((inspected) => inspected.snapshot)
        )
      })
      const empty = yield* inspect({})
      assert.isUndefined(empty)
      yield* TempRepo.write({ root, file: "excluded.md", content: "skip" })
      yield* TempRepo.write({
        root,
        file: "traits/filtered.md",
        content: "---\nname: example\npath: '**/*.ts'\ncontent: 'no-match'\nassertion: Check.\npurpose: Explain.\n---\n"
      })
      const probabilities = { conforming: 0.9, violating: 0.1, "not-applicable": 0 }
      yield* TestDatabase.seed([
        {
          path: "a.ts",
          model: "openai/gpt",
          fileDigest: digest,
          criteriaDigest: trait.pin.digest,
          assessment: {
            segments: [
              { location: "1:1-1:4", scores: { applicability: 1, conformance: 0.9, probabilities } },
              { location: "1:4-1:9", scores: TestScores.make(0) }
            ]
          }
        }
      ]).pipe(database)
      yield* TestDatabase.seedDistinctComparisons.pipe(Effect.provide(TempRepo.layer(root)), database)
      const verbose = yield* client.callTool({ name: "check", arguments: { verbose: true } })
      const detail = yield* pipe(verbose.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.deepEqual<unknown>(detail.report?.guidance, {
        "traits/example.md": { assertion: "Check this.", purpose: "Explain why." },
        "traits/filtered.md": { assertion: "Check.", purpose: "Explain." }
      })
      yield* fs.writeFileString(path.join(root, "traits.json"), "invalid")
      yield* fs.writeFileString(path.join(root, "a.ts"), "different")
      const snapshot = yield* inspect({ path: "a.ts" })
      assert.isDefined(snapshot)
      assert.deepEqual<unknown>(snapshot.files, [{ path: "a.ts", digest }])
      assert.deepEqual<unknown>(snapshot.excluded, [{ path: "a.ts", trait: "traits/filtered.md", by: "content" }])
      assert.deepEqual(
        Array.map(snapshot.report.findings, (finding) => finding.verdict._tag),
        ["Conforming", "NotApplicable"]
      )
      assert.deepEqual<unknown>(snapshot.report.findings[0]?.scores.probabilities, probabilities)
      assert.deepEqual<unknown>(snapshot.report.findings[1]?.scores.probabilities, {
        conforming: 0,
        violating: 0,
        "not-applicable": 1
      })
      const selected = yield* inspect({
        path: "a.ts",
        trait: "traits/example.md",
        location: { start: { line: 1, column: 4 }, end: { line: 1, column: 6 } }
      })
      assert.deepEqual(selected?.report.findings, [snapshot.report.findings[1]!])
      assert.deepEqual(selected?.excluded, [])
      assert.deepEqual(selected?.files, snapshot.files)
      assert.lengthOf(selected!.checkContext.traits, 1)
      assert.deepEqual(selected?.checkContext.traits[0], trait)
      const skipped = yield* inspect({ path: "excluded.md", trait: "traits/example.md" })
      assert.deepEqual<unknown>(skipped?.excluded, [{ path: "excluded.md", trait: "traits/example.md", by: "path" }])
      assert.isEmpty(skipped!.files)
      assert.isEmpty(skipped!.report.findings)
      assert.isEmpty(skipped!.report.incomplete)
      const repeated = yield* inspect({ path: "a.ts" })
      assert.deepEqual(repeated, snapshot)
    })
  )

  it.effect(
    "reinterprets cached subject scores without model calls and rejects dismissals after the cutoff changes",
    () =>
      Effect.gen(function* () {
        const { fs, path, root, client, runCheck, cache } = yield* setupDismissals
        yield* cache({ files: ["a.ts"], applicability: 0.5 })
        const first = yield* runCheck
        const decoded = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
        assert.deepEqual<unknown>(decoded.report?.uncertain, {
          "traits/example.md": {
            assertion: "Check this.",
            range: [0.45, 0.55],
            segments: [{ path: "a.ts", reason: "applicability", scores: TestScores.make(0.5, 0.1) }]
          }
        })
        const config = path.join(root, "traits.json")
        const original = yield* fs.readFileString(config)
        yield* fs.writeFileString(config, `{"models":{"decision":"openai/gpt"},"threshold":[0.5,0.5]}`)
        const second = yield* runCheck
        const changed = yield* pipe(second.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
        assert.strictEqual(changed.report?.files[0]?.suspicions?.[0].metadata.id, 1)
        yield* fs.writeFileString(config, original)
        const rejected = yield* client.callTool({
          name: "dismiss",
          arguments: { dismissals: [{ id: 1, reason: "Stale" }] }
        })
        assert.deepEqual(rejected.structuredContent, {
          accepted: [],
          rejected: [{ id: 1, reason: "Stale" }]
        })
      })
  )

  it.effect("reports uncertain conformance without a finding ID and reinterprets it from cache", () =>
    Effect.gen(function* () {
      const { fs, path, root, runCheck, cache } = yield* setupDismissals
      yield* cache({ files: ["a.ts"], applicability: 0.8, conformance: 0.49 })
      const first = yield* runCheck
      const decoded = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.deepEqual<unknown>(decoded.report?.files, [])
      assert.deepEqual<unknown>(decoded.report?.uncertain, {
        "traits/example.md": {
          assertion: "Check this.",
          range: [0.45, 0.55],
          segments: [{ path: "a.ts", reason: "conformance", scores: TestScores.make(0.8, 0.49) }]
        }
      })
      yield* fs.writeFileString(
        path.join(root, "traits.json"),
        `{"models":{"decision":"openai/gpt"},"threshold":[0.5,0.5]}`
      )
      const next = yield* runCheck
      const changed = yield* pipe(next.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.strictEqual(changed.report?.files[0]?.suspicions?.[0].metadata.id, 1)
    })
  )

  it.effect("rejects a finding after its trait moves or its criteria change, and keeps it through other edits", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, runCheck, cache } = yield* setupDismissals
      yield* cache({ files: ["a.ts"] })
      yield* runCheck
      const dismiss = client.callTool({
        name: "dismiss",
        arguments: { dismissals: [{ id: 1, reason: "Encoded fixture" }] }
      })
      const file = path.join(root, "traits/example.md")
      const moved = path.join(root, "traits/moved.md")
      const content = yield* fs.readFileString(file)
      const stale = { accepted: [], rejected: [{ id: 1, reason: "Stale" }] }
      const edited = { ...stale, warning: unchecked("traits/example.md") }
      yield* fs.rename(file, moved)
      const renamed = yield* dismiss
      assert.deepEqual(renamed.structuredContent, {
        ...stale,
        warning: unchecked("traits/example.md", "traits/moved.md")
      })
      yield* fs.rename(moved, file)
      yield* fs.writeFileString(file, String.replace(content, "Check this.", "Check that."))
      const reworded = yield* dismiss
      assert.deepEqual(reworded.structuredContent, edited)
      yield* fs.writeFileString(file, `${content}\nExamples.\n`)
      const illustrated = yield* dismiss
      assert.deepEqual(illustrated.structuredContent, edited)
      yield* fs.writeFileString(file, String.replace(content, "name: example", "name: renamed"))
      const renamedTrait = yield* dismiss
      assert.deepEqual(renamedTrait.structuredContent, { accepted: [1], rejected: [] })
    })
  )

  it.effect("limits dismissals to current, unchanged findings and persists accepted evidence", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, saved, runCheck, cache } = yield* setupDismissals
      yield* cache({ files: ["a.ts"] })
      const dismiss = (id: number) =>
        client.callTool({ name: "dismiss", arguments: { dismissals: [{ id, reason: "Encoded fixture" }] } })
      const first = yield* runCheck
      const response = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.strictEqual(response.report?.files[0]?.suspicions?.[0].metadata.id, 1)
      yield* runCheck
      const expired = yield* dismiss(1)
      assert.deepEqual(expired.structuredContent, {
        accepted: [],
        rejected: [{ id: 1, reason: "Stale" }]
      })
      const config = path.join(root, "traits.json")
      const original = yield* fs.readFileString(config)
      yield* fs.writeFileString(config, `{"models":{"decision":"openai/other"}}`)
      const switched = yield* dismiss(2)
      assert.deepEqual(switched.structuredContent, { accepted: [], rejected: [{ id: 2, reason: "Stale" }] })
      yield* fs.writeFileString(config, original)
      yield* fs.writeFileString(path.join(root, "a.ts"), "changed")
      const changed = yield* dismiss(2)
      assert.deepEqual(changed.structuredContent, {
        accepted: [],
        rejected: [{ id: 2, reason: "Stale" }],
        warning: unchecked("a.ts")
      })
      yield* fs.writeFileString(path.join(root, "a.ts"), "export {}")
      yield* runCheck
      const inspect = client.callTool({ name: "inspect", arguments: { path: "a.ts" } }).pipe(
        Effect.flatMap((result) =>
          pipe(
            result.structuredContent,
            S.decodeUnknownEffect(Mcp.Inspect.InspectResult, { onExcessProperty: "error" })
          )
        ),
        Effect.map((result) => result.snapshot?.report.findings[0]?.verdict)
      )
      const suspicion = yield* inspect
      const fixture = Reason.make("Encoded fixture")
      assert.deepEqual(
        suspicion,
        Report.Finding.FindingVerdict.cases.Suspicion.make({
          metadata: { id: Report.FindingId.make(3), dismissible: true }
        })
      )
      const accepted = yield* dismiss(3)
      const dismissed = yield* inspect
      assert.deepEqual(dismissed, Report.Finding.FindingVerdict.cases.Dismissed.make({ reason: fixture }))
      assert.deepEqual(accepted.structuredContent, { accepted: [3], rejected: [] })
      const duplicate = yield* dismiss(3)
      assert.deepEqual(duplicate.structuredContent, {
        accepted: [],
        rejected: [{ id: 3, reason: "Stale" }]
      })
      const segments = yield* saved
      assert.include(
        Array.map(segments, (segment) => segment.dismissed),
        "Encoded fixture"
      )
      assert.include(
        Array.map(segments, (segment) => segment.scores.conformance),
        0.1
      )
      const clean = yield* runCheck
      assert.deepEqual(clean.structuredContent, {})
      const verbose = yield* client.callTool({ name: "check", arguments: { verbose: true } })
      const detail = yield* pipe(verbose.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.deepEqual<unknown>(detail.report?.findings, [
        {
          path: "a.ts",
          trait: "traits/example.md",
          threshold: [0.45, 0.55],
          scores: TestScores.make(1, 0.1),
          verdict: Report.Finding.FindingVerdict.cases.Dismissed.make({ reason: fixture })
        }
      ])
      assert.isEmpty(detail.report!.files)
    })
  )

  it.effect("keeps IDs after a failed check and accepts a retry only once", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, runCheck, cache } = yield* setupDismissals
      yield* cache({ files: ["a.ts"] })
      yield* runCheck
      const config = path.join(root, "traits.json")
      const original = yield* fs.readFileString(config)
      yield* fs.writeFileString(config, "invalid")
      const failed = yield* runCheck
      assert.isTrue(failed.isError)
      yield* fs.writeFileString(config, original)

      const entry = { id: 1, reason: "Encoded fixture" }
      const duplicate = yield* client.callTool({ name: "dismiss", arguments: { dismissals: [entry, entry] } })
      assert.deepEqual(duplicate.structuredContent, {
        accepted: [],
        rejected: [{ id: 1, reason: "Duplicate" }]
      })
      const responses = yield* Effect.all(
        Array.makeBy(2, () => client.callTool({ name: "dismiss", arguments: { dismissals: [entry] } })),
        { concurrency: "unbounded" }
      )
      assert.sameDeepMembers(
        Array.map(responses, (response) => response.structuredContent),
        [
          { accepted: [1], rejected: [] },
          { accepted: [], rejected: [{ id: 1, reason: "Stale" }] }
        ]
      )
    })
  )

  it.effect("marks a narrowed check as partial and names files added since until a full check", () =>
    Effect.gen(function* () {
      const { root, client, runCheck, cache } = yield* setupDismissals
      yield* cache({ files: ["a.ts"] })
      const dismiss = (id: number) =>
        client.callTool({ name: "dismiss", arguments: { dismissals: [{ id, reason: "Encoded fixture" }] } })
      const narrowed = yield* client.callTool({ name: "check", arguments: { files: "a.ts" } })
      const reply = yield* pipe(narrowed.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.strictEqual(reply.warning, Mcp.Check.narrowedNotice)
      const inspected = yield* client.callTool({ name: "inspect", arguments: {} })
      const { snapshot } = yield* pipe(
        inspected.structuredContent,
        S.decodeUnknownEffect(Mcp.Inspect.InspectResult, { onExcessProperty: "error" })
      )
      assert.deepEqual<unknown>(snapshot?.narrowed, { files: ["a.ts"] })
      yield* TempRepo.write({ root, file: "b.ts", content: "export {}" })
      const partial = yield* dismiss(1)
      assert.deepEqual(partial.structuredContent, {
        accepted: [1],
        rejected: [],
        warning:
          "The latest check was narrowed and says nothing about the other files and traits. Finish with a check that gives neither files nor traits."
      })
      const full = yield* runCheck
      const second = yield* pipe(full.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isUndefined(second.warning)
      const settled = yield* dismiss(999)
      assert.deepEqual(settled.structuredContent, { accepted: [], rejected: [{ id: 999, reason: "Stale" }] })
      yield* TempRepo.write({ root, file: "c.ts", content: "export {}" })
      const added = yield* dismiss(999)
      assert.deepEqual(added.structuredContent, {
        accepted: [],
        rejected: [{ id: 999, reason: "Stale" }],
        warning: unchecked("c.ts")
      })
    })
  )

  it.effect("saves valid dismissals together and rejects stale, repeated and unknown IDs", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, saved, runCheck, cache } = yield* setupDismissals
      const files = ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts"]
      for (const file of files) {
        yield* fs.writeFileString(path.join(root, file), "export {}")
      }
      yield* cache({ files })
      const batch = yield* runCheck
      const { report } = yield* pipe(batch.structuredContent, S.decodeUnknownEffect(Mcp.Check.CheckReply))
      assert.isDefined(report)
      const ids = Record.fromIterableWith(
        report.files,
        (file) => [file.path, file.suspicions?.[0].metadata.id] as const
      )
      yield* fs.writeFileString(path.join(root, "b.ts"), "changed")
      yield* fs.remove(path.join(root, "f.ts"))
      yield* fs.symlink("missing-target", path.join(root, "f.ts"))
      yield* cache({ files: files.slice(0, 4) })
      const mixed = yield* client.callTool({
        name: "dismiss",
        arguments: {
          dismissals: [
            { id: ids["a.ts"], reason: "First evidence" },
            { id: ids["b.ts"], reason: "Stale evidence" },
            { id: ids["c.ts"], reason: "Other evidence" },
            { id: ids["d.ts"], reason: "Duplicate" },
            { id: ids["d.ts"], reason: "Conflicting duplicate" },
            { id: ids["e.ts"], reason: "Removed assessment" },
            { id: ids["f.ts"], reason: "Unreadable file" },
            { id: 999, reason: "Unknown" }
          ]
        }
      })
      assert.deepEqual(mixed.structuredContent, {
        accepted: [ids["a.ts"], ids["c.ts"]],
        rejected: [
          { id: ids["b.ts"], reason: "Stale" },
          { id: ids["d.ts"], reason: "Duplicate" },
          { id: ids["e.ts"], reason: "Stale" },
          { id: ids["f.ts"], reason: "Unreadable" },
          { id: 999, reason: "Stale" }
        ],
        warning: unchecked("b.ts", "f.ts")
      })
      const segments = yield* saved
      const reasons = Array.map(segments, (segment) => segment.dismissed)
      assert.include(reasons, "First evidence")
      assert.include(reasons, "Other evidence")
      assert.notInclude(reasons, "Stale evidence")
      assert.notInclude(reasons, "Duplicate")
    })
  )
})
