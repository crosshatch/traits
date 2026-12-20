import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  FileSystem,
  HashMap,
  Layer,
  Option,
  Path,
  pipe,
  Record,
  Runtime,
  Schema as S,
  String
} from "effect"
import { McpProtocol, McpSchema, McpTest } from "effect/ai"
import { Digest as CryptoDigest } from "effect/crypto"

import * as Allowance from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as IncompleteAssessmentReason from "../Assessment/IncompleteAssessmentReason.ts"
import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import { Evaluation } from "../EvaluationResult/Evaluation.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as GitRun from "../Git/GitRun.ts"
import * as AllowancePrompts from "../Mcp/AllowancePrompts.ts"
import * as Findings from "../Mcp/Findings.ts"
import * as Mcp from "../Mcp/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as ProjectLock from "../ProjectLock/index.ts"
import * as Report from "../Report/index.ts"
import { Reason } from "../schema/Reason.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Hash from "../util/Digest.ts"
import * as Registry from "./Registry.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"
import { testScores } from "./TestScores.ts"

const commit = Effect.fnUntraced(function* (root: string) {
  yield* GitRun.run(["-C", root, "add", "--", "."])
  yield* GitRun.run([
    "-C",
    root,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "commit",
    "-qm",
    "Snapshot"
  ])
})

const setup = Effect.fnUntraced(function* (
  http: ReturnType<typeof Registry.layer> = Registry.layerLatest(PackageJson.version)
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
      http,
      ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENAI_API_KEY: "key" })),
      Layer.mergeAll(AssessmentStore.layer, TraitsJournal.layerFromFs, AllowanceStore.layer).pipe(
        Layer.provideMerge(ProjectLock.layer),
        Layer.provideMerge(TraitsSession.layer),
        Layer.provideMerge(Database.layer)
      )
    ).pipe(Layer.provideMerge(Layer.succeed(GitRoot, { root, main: undefined })))
  )
  const client = yield* McpTest.makeClient(Mcp.layer, {
    protocols: [McpProtocol.v2025_11_25]
  }).pipe(Effect.provide(services))

  return { fs, path, root, services, client, journal: Context.get(services, TraitsJournal.TraitsJournal) }
})

const promptSession = AllowancePrompts.AllowancePrompts.pipe(Effect.provide(AllowancePrompts.layer))

const allowanceClient = (elicit: McpSchema.McpReverseClient["elicit"]) => {
  const clientInfo = McpSchema.Implementation.make({ name: "test", version: "1" })
  const capabilities = McpSchema.ClientCapabilities.make({ elicitation: { form: {} } })
  return Layer.succeed(McpSchema.McpServerClient, {
    clientId: 1,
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

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Mcp", (it) => {
  it.effect("keeps retained paths and places new traits beside the first input across directories", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"}}')
      yield* TempRepo.write(root, "src/check.trait.md", "---\nname: check\npurpose: Check.\n---\n")
      const result = yield* client.callTool({
        name: "evolve",
        arguments: {
          reason: "Combine shared requirements.",
          before: ["check", "example"],
          after: [
            { name: "example", purpose: "Combined." },
            { name: "detail", purpose: "Specific." }
          ]
        }
      })
      assert.deepEqual(result.structuredContent, {
        before: ["src/check.trait.md", "traits/example.md"],
        after: ["traits/example.md", "src/detail.trait.md"]
      })
      const retained = yield* fs.readFileString(path.join(root, "traits/example.md"))
      assert.notInclude(retained, "revision:")
      assert.notInclude(retained, "assertion:")
      const detail = yield* fs.readFileString(path.join(root, "src/detail.trait.md"))
      assert.notInclude(detail, "parents:")
      assert.notInclude(detail, "example")
    })
  )

  it.effect("splits and recombines named traits, preserving the retained path and Markdown body", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, journal: store } = yield* setup()
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"}}')
      yield* commit(root)
      const journal = path.join(root, TraitsJournal.filename)
      const split = yield* client.callTool({
        name: "evolve",
        arguments: {
          reason: "Separate the checks.",
          before: ["example"],
          after: [
            { name: "example", purpose: "First." },
            { name: "second", purpose: "Second.", body: "## Examples\n\nExample." }
          ]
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
          reason: "Recombine the checks.",
          before: ["second", "example"],
          after: [{ name: "combined", purpose: "Both.", assertion: "Check both." }]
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
      const { versions, evolutions } = yield* store.read
      const entries = Array.fromIterable(evolutions.values())
      assert.deepEqual(
        Array.map(entries, (entry) => entry.reason),
        ["Separate the checks.", "Recombine the checks."]
      )
      assert.strictEqual(HashMap.size(versions), 4)
      assert.strictEqual(HashMap.getUnsafe(versions, entries[0]!.after[1]!), second)
      assert.deepEqual(entries[1]?.before, Array.reverse(entries[0]!.after))
      yield* commit(root)
      const decoded = yield* store.read
      assert.deepEqual(TraitsJournal.parents(decoded, entries[1]!.after[0]!), entries[0]!.after)
      assert.deepEqual(TraitsJournal.children(decoded, entries[0]!.before[0]!), entries[0]!.after)
      const removed = yield* client.callTool({
        name: "evolve",
        arguments: { before: ["combined"], after: [], reason: "Remove obsolete check." }
      })
      assert.deepEqual(removed.structuredContent, { before: ["traits/combined.md"], after: [] })
      const updated = yield* store.read
      const deletion = Array.fromIterable(updated.evolutions.values())[2]!
      assert.deepEqual(deletion.before, entries[1]!.after)
      const head = yield* GitRun.run(["-C", root, "rev-parse", "HEAD"])
      assert.strictEqual(deletion.gitHead, String.trim(head))
      assert.notStrictEqual(deletion.gitHead, entries[1]?.gitHead)
    })
  )

  it.effect("preserves each intermediate definition and reason through a squash merge", () =>
    Effect.gen(function* () {
      const { root, client, journal } = yield* setup()
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"}}')
      yield* commit(root)
      const git = (...args: Array<string>) => GitRun.run(["-C", root, ...args])
      yield* git("switch", "-c", "revisions")
      for (const purpose of ["Second.", "Third.", "Fourth."]) {
        const result = yield* client.callTool({
          name: "evolve",
          arguments: { before: ["example"], after: [{ name: "example", purpose }], reason: purpose }
        })
        assert.isNotTrue(result.isError)
        yield* commit(root)
      }
      yield* git("switch", "-")
      yield* git("merge", "--squash", "revisions")
      yield* commit(root)
      yield* git("branch", "-D", "revisions")
      const lineage = yield* journal.read
      const { versions, evolutions } = lineage
      const entries = Array.fromIterable(evolutions.values())
      assert.lengthOf(entries, 3)
      assert.strictEqual(HashMap.size(versions), 4)
      assert.deepEqual(entries[2]?.before, entries[1]?.after)
      assert.deepEqual(entries[1]?.before, entries[0]?.after)
      assert.include(HashMap.getUnsafe(versions, entries[2]!.before[0]!), "Third.")
      assert.deepEqual(TraitsJournal.parents(lineage, entries[2]!.after[0]!), entries[2]!.before)
      assert.deepEqual(TraitsJournal.children(lineage, entries[0]!.before[0]!), entries[0]!.after)
      assert.deepEqual(
        Array.map(entries, ({ reason }) => reason),
        ["Second.", "Third.", "Fourth."]
      )
    })
  )

  it.effect("rejects ambiguous edits and rolls back ignored replacements without losing originals", () =>
    Effect.gen(function* () {
      const { fs, path, root, client } = yield* setup()
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"},"exclude":["traits/hidden.md"]}')
      const file = path.join(root, "traits/example.md")
      const original = yield* fs.readFileString(file)
      for (const [before, names] of [
        [[], []],
        [["missing"], ["new"]],
        [["example", "example"], []],
        [[], ["example"]],
        [["example"], ["new", "new"]],
        [["example"], ["new", "hidden"]]
      ] as const) {
        const result = yield* client.callTool({
          name: "evolve",
          arguments: {
            reason: "Replace.",
            before,
            after: Array.map(names, (name) => ({ name, purpose: "Replacement." }))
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
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"}}')
      yield* TempRepo.write(root, "traits.journal", "broken")
      const file = path.join(root, "traits/example.md")
      const original = yield* fs.readFileString(file)
      const result = yield* client.callTool({
        name: "evolve",
        arguments: { before: ["example"], after: [{ name: "new", purpose: "New." }], reason: "Rename." }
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

  it.effect("creates and removes a standalone trait with an empty input or output list", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, journal: store } = yield* setup()
      yield* TempRepo.write(root, "traits.json", '{"models":{"decision":"openai/gpt"}}')
      const created = yield* client.callTool({
        name: "evolve",
        arguments: { reason: "Create.", before: [], after: [{ name: "new", purpose: "Guidance." }] }
      })
      assert.deepEqual(created.structuredContent, { before: [], after: ["new.trait.md"] })
      const removed = yield* client.callTool({
        name: "evolve",
        arguments: { reason: "Remove.", before: ["new"], after: [] }
      })
      assert.deepEqual(removed.structuredContent, { before: ["new.trait.md"], after: [] })
      const exists = yield* fs.exists(path.join(root, "new.trait.md"))
      assert.isFalse(exists)
      const { versions, evolutions } = yield* store.read
      const entries = Array.fromIterable(evolutions.values())
      assert.strictEqual(HashMap.size(versions), 1)
      assert.deepEqual(entries[0]?.before, [])
      assert.isUndefined(entries[0]?.gitHead)
      assert.deepEqual(entries[1]?.before, entries[0]?.after)
      assert.deepEqual(entries[1]?.after, [])
    })
  )

  it.effect("leaves funding prompts to the parent of an inherited session", () =>
    Effect.gen(function* () {
      const { ensureAvailable, request } = yield* promptSession.pipe(
        Effect.provideService(TraitsSession.TraitsSession, { id: "parent-run", inherited: true })
      )
      const client = allowanceClient(() => Effect.die("Unexpected funding prompt"))
      const error = yield* ensureAvailable.pipe(Effect.provide(client), Effect.flip)
      assert.instanceOf(error, Allowance.AllowanceError)
      assert.strictEqual(error.reason._tag, "Exhausted")
      const status = yield* request.pipe(Effect.provide(client))
      assert.strictEqual(status._tag, "Inherited")
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("prompts once for concurrent checks and respects a declined top-off until the server restarts", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = allowanceClient(() =>
        Effect.gen(function* () {
          prompts++
          yield* Effect.yieldNow
          return prompts === 2
            ? McpSchema.ElicitDeclineResult.make({ action: "decline" })
            : McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } })
        })
      )
      const allowance = yield* AllowanceStore.AllowanceStore
      const checks = ({ ensureAvailable }: typeof AllowancePrompts.AllowancePrompts.Service) =>
        ensureAvailable.pipe(
          Effect.isSuccess,
          Effect.replicateEffect(2, { concurrency: "unbounded" }),
          Effect.provide(client)
        )
      const session = yield* promptSession
      const call = checks(session)
      const initial = yield* call
      assert.deepEqual(initial, [true, true])
      assert.strictEqual(prompts, 1)
      yield* allowance.record({
        requests: 1,
        inputTokens: 1_000_000,
        outputTokens: 0,
        cost: 0,
        unpricedRequests: 0
      })
      const declined = yield* call
      assert.deepEqual(declined, [false, false])
      assert.strictEqual(prompts, 2)
      const repeated = yield* call
      assert.deepEqual(repeated, [false, false])
      assert.strictEqual(prompts, 2)
      const restarted = yield* promptSession
      const resumed = yield* checks(restarted)
      assert.deepEqual(resumed, [true, true])
      assert.strictEqual(prompts, 3)
      const { limit } = yield* allowance.status
      assert.strictEqual(limit, 2_000_000)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("only resumes automatic prompts after an explicit request succeeds", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = allowanceClient(() => {
        prompts++
        return Effect.succeed(
          prompts <= 2
            ? McpSchema.ElicitDeclineResult.make({ action: "decline" })
            : McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } })
        )
      })
      const { ensureAvailable: automatic, request } = yield* promptSession
      const check = automatic.pipe(Effect.provide(client))
      const resume = request.pipe(Effect.provide(client))
      yield* Effect.flip(check)
      const declined = yield* resume
      assert.strictEqual(declined._tag, "Declined")
      yield* Effect.flip(check)
      assert.strictEqual(prompts, 2)

      const otherClient = allowanceClient(() =>
        Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } }))
      )
      const approved = yield* request.pipe(Effect.provide(otherClient))
      assert.strictEqual(approved._tag, "Available")
      yield* check
      assert.strictEqual(prompts, 2)
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.record({
        requests: 1,
        inputTokens: 1_000_000,
        outputTokens: 0,
        cost: 0,
        unpricedRequests: 0
      })
      yield* check
      assert.strictEqual(prompts, 3)
      const { limit } = yield* allowance.status
      assert.strictEqual(limit, 2_000_000)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("rejects a top-off that would overflow the weekly limit", () =>
    Effect.gen(function* () {
      const client = allowanceClient(() =>
        Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } }))
      )
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.record({
        requests: 1,
        inputTokens: Number.MAX_SAFE_INTEGER,
        outputTokens: 0,
        cost: 0,
        unpricedRequests: 0
      })
      const { request } = yield* promptSession
      const error = yield* request.pipe(Effect.provide(client), Effect.flip)
      assert.strictEqual(error.reason._tag, "TooLarge")
      assert.strictEqual(Runtime.getErrorExitCode(error), 3)
      const { limit } = yield* allowance.status
      assert.strictEqual(limit, Number.MAX_SAFE_INTEGER)
    }).pipe(Effect.provide(TempAllowance.layer(Number.MAX_SAFE_INTEGER)))
  )

  it.effect("keeps a limit set elsewhere while the initial prompt is open", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const client = allowanceClient(() =>
        allowance
          .set(undefined, Allowance.AllowanceLimit.make(500))
          .pipe(
            Effect.orDie,
            Effect.as(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } }))
          )
      )
      const { ensureAvailable } = yield* promptSession
      yield* ensureAvailable.pipe(Effect.provide(client))
      const saved = yield* allowance.status
      assert.strictEqual(saved.limit, 500)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("continues the same operation after an approved top-off", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const client = allowanceClient(({ message }) => {
        messages.push(message)
        return Effect.succeed(McpSchema.ElicitAcceptResult.make({ action: "accept", content: { amount: "1M" } }))
      })
      const { ensureAvailable } = yield* promptSession
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* ensureAvailable.pipe(Effect.provide(client))
      yield* allowance.record({
        requests: 1,
        inputTokens: 1_000_000,
        outputTokens: 0,
        cost: 0,
        unpricedRequests: 0
      })
      yield* ensureAvailable.pipe(Effect.provide(client))
      const spend = yield* allowance.sessionSpend
      assert.strictEqual(spend.requests, 1)
      assert.lengthOf(messages, 2)
      assert.include(messages[0], "Run trait evaluations?")
      assert.include(messages[1], "Raise the weekly decision model allowance?")
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect("respects an initial decline across calls and resumes when funded elsewhere", () =>
    Effect.gen(function* () {
      let prompts = 0
      const client = allowanceClient(() => {
        prompts++
        return Effect.succeed(McpSchema.ElicitDeclineResult.make({ action: "decline" }))
      })
      const { ensureAvailable: automatic } = yield* promptSession
      const check = automatic.pipe(Effect.provide(client))
      const first = yield* Effect.flip(check)
      const second = yield* Effect.flip(check)
      assert.instanceOf(first, Allowance.AllowanceError)
      assert.strictEqual(first.reason._tag, "Exhausted")
      assert.instanceOf(second, Allowance.AllowanceError)
      assert.strictEqual(second.reason._tag, "Exhausted")
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Allowance.AllowanceLimit.make(500))
      yield* check
      assert.strictEqual(prompts, 1)
    }).pipe(Effect.provide(TempAllowance.layer()))
  )

  it.effect(
    "lists evaluate, reports what needs attention, asks for an allowance, and returns setup failures as tool errors",
    () =>
      Effect.gen(function* () {
        const { fs, path, root, services, client } = yield* setup()
        const broken = yield* Mcp.instructions.pipe(Effect.provide(services))
        assert.include(broken, "Traits cannot run until its setup is fixed.")
        assert.include(broken, path.join(root, "traits.json"))

        const { tools } = yield* client.listTools()
        assert.deepEqual(
          Array.map(tools, ({ name }) => name),
          ["evaluate", "inspect", "dismiss", "evolve", "setAllowance"]
        )

        const unconfigured = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isTrue(unconfigured.isError)
        const [message] = unconfigured.content
        assert.include(message?.type === "text" ? message.text : "", path.join(root, "traits.json"))

        yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
        const unsupported = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isTrue(unsupported.isError)
        const [reason] = unsupported.content
        assert.include(reason?.type === "text" ? reason.text : "", "supports form elicitation")

        const allowance = Context.get(services, AllowanceStore.AllowanceStore)
        yield* allowance.set(undefined, Allowance.AllowanceLimit.make(1_000_000))
        const resumed = yield* client.callTool({ name: "setAllowance", arguments: {} })
        assert.deepEqual(resumed.structuredContent, { status: { _tag: "Available" } })
        const evaluated = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isNotTrue(evaluated.isError)
        const working = yield* Mcp.instructions.pipe(Effect.provide(services))
        assert.notInclude(working, "Traits cannot run")
        assert.include(working, "user feedback or a review comment")
        assert.include(working, "check existing traits for overlap")
        assert.include(working, "Once the user authorizes the change, use evolve")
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
        assert.notInclude(outdated, "Traits cannot run")
        assert.match(outdated, /^Warning: Traits update available \(.* → 999\.0\.0\)\./u)
        assert.deepEqual(evaluated.structuredContent, {
          report: {
            files: [
              {
                path: "a.ts",
                incomplete: [{ trait: "example", reason: { _tag: "InvalidResponseError" } }]
              }
            ],
            guidance: {}
          }
        })

        yield* allowance.record({
          requests: 1,
          inputTokens: 1_000_000,
          outputTokens: 0,
          cost: 0,
          unpricedRequests: 0
        })
        const exhausted = yield* client.callTool({ name: "evaluate", arguments: {} })
        assert.isTrue(exhausted.isError)
        const [failure] = exhausted.content
        assert.include(failure?.type === "text" ? failure.text : "", "supports form elicitation")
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
      yield* Context.get(services, AllowanceStore.AllowanceStore).set(
        undefined,
        Allowance.AllowanceLimit.make(1_000_000)
      )
      const result = yield* client.callTool({ name: "evaluate", arguments: {} })
      assert.deepEqual(result.structuredContent, {
        report: {
          files: [
            {
              path: "a.ts",
              incomplete: [{ trait: "example", reason: { _tag: "RateLimitError", retryAfterSeconds: 90 } }]
            }
          ],
          guidance: {}
        }
      })
      const { report } = yield* pipe(result.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.isDefined(report)
      const reason = report.files[0]?.incomplete?.[0].reason
      assert.isDefined(reason)
      assert.include(IncompleteAssessmentReason.render(reason), "Retry in 90 seconds.")
    })
  )

  it.effect("distinguishes ineligible findings from expired IDs across evaluations", () =>
    Effect.gen(function* () {
      const findings = yield* Findings.Findings
      const digest = String.repeat("a", 64)
      const evaluation = yield* S.decodeEffect(Evaluation)({
        model: "openai/example",
        threshold: [0.45, 0.55],
        traits: [
          {
            file: { path: "traits/example.md", digest },
            content: { name: "example", purpose: "Example", assertion: "Check.", prelude: "Read first." }
          }
        ],
        files: {
          "a.ts": {
            digest,
            traits: {
              "traits/example.md": {
                _tag: "Assessed",
                assessment: { segments: [{ scores: testScores(1, 0.1) }] }
              }
            }
          }
        }
      })
      const first = (yield* findings.publish(evaluation))?.findings[0]?.verdict
      assert(first?._tag === "Violation")
      assert.isFalse(first.dismissible)
      assert.strictEqual(findings.resolve(first.id), "NotDismissible")
      const second = (yield* findings.publish(evaluation))?.findings[0]?.verdict
      assert(second?._tag === "Violation")
      assert.strictEqual(second.id, first.id + 1)
      assert.isUndefined(findings.resolve(first.id))
      assert.strictEqual(findings.resolve(second.id), "NotDismissible")
    }).pipe(Effect.provide(Findings.layer))
  )

  const setupDismissals = Effect.gen(function* () {
    const { fs, path, root, client, services } = yield* setup()
    yield* fs.writeFileString(path.join(root, "traits.json"), `{"models":{"decision":"openai/gpt"}}`)
    const markdown = yield* fs.readFileString(path.join(root, "traits/example.md"))
    const version = yield* pipe(markdown, Hash.fromJson(S.String))
    const digest = yield* pipe("export {}", Hash.fromJson(S.String))
    const database = Effect.provide(Context.pick(Database.Database)(services))
    const saved = TestDatabase.assessments.pipe(
      Effect.map((rows) => JSON.stringify(rows)),
      database
    )
    const evaluate = () => client.callTool({ name: "evaluate", arguments: {} })
    const cache = (files: Array<string>, applicability = 1, adherence = 0.1) =>
      TestDatabase.seed(
        Array.map(files, (path) => ({
          path,
          traitPath: "traits/example.md",
          model: "openai/gpt",
          fileDigest: digest,
          traitDigest: version,
          assessment: { segments: [{ scores: testScores(applicability, adherence) }] }
        }))
      ).pipe(database)
    return { fs, path, root, client, saved, evaluate, cache, database, digest, version }
  })

  it.effect("inspects a passing snapshot by path, trait and half-open range without new work", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, database, digest, version } = yield* setupDismissals
      const inspect = Effect.fnUntraced(function* (args: Record<string, unknown>) {
        const result = yield* client.callTool({ name: "inspect", arguments: args })
        assert.isFalse(result.isError === true)
        return (yield* S.decodeUnknownEffect(Mcp.Inspect.InspectResult)(result.structuredContent)).snapshot
      })
      const empty = yield* inspect({})
      assert.isUndefined(empty)
      yield* TempRepo.write(root, "excluded.md", "skip")
      yield* TempRepo.write(
        root,
        "traits/filtered.md",
        "---\nname: filtered\npath: '**/*.ts'\ncontent: 'no-match'\nassertion: Check.\npurpose: Explain.\n---\n"
      )
      const probabilities = { compliant: 0.9, violation: 0.1, "not-applicable": 0 }
      yield* TestDatabase.seed([
        {
          path: "a.ts",
          traitPath: "traits/example.md",
          model: "openai/gpt",
          fileDigest: digest,
          traitDigest: version,
          assessment: {
            segments: [
              { location: "1:1-1:4", scores: { applicability: 1, adherence: 0.9, probabilities } },
              { location: "1:4-1:9", scores: testScores(0) }
            ]
          }
        }
      ]).pipe(database)
      const verbose = yield* client.callTool({ name: "evaluate", arguments: { verbose: true } })
      const detail = yield* S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult)(verbose.structuredContent)
      assert.deepEqual<unknown>(detail.report?.guidance, {
        example: { assertion: "Check this.", purpose: "Explain why." },
        filtered: { assertion: "Check.", purpose: "Explain." }
      })
      yield* fs.writeFileString(path.join(root, "traits.json"), "invalid")
      yield* fs.writeFileString(path.join(root, "a.ts"), "different")
      const snapshot = yield* inspect({ path: "a.ts" })
      assert.isDefined(snapshot)
      assert.deepEqual<unknown>(snapshot.files, [{ path: "a.ts", digest }])
      assert.deepEqual<unknown>(snapshot.excluded, [{ path: "a.ts", trait: "filtered", by: "content" }])
      assert.deepEqual(
        Array.map(snapshot.report.findings, (item) => item.verdict._tag),
        ["Compliant", "NotApplicable"]
      )
      assert.deepEqual<unknown>(snapshot.report.findings[0]?.scores.probabilities, probabilities)
      assert.deepEqual<unknown>(snapshot.report.findings[1]?.scores.probabilities, {
        compliant: 0,
        violation: 0,
        "not-applicable": 1
      })
      const selected = yield* inspect({
        path: "a.ts",
        trait: "example",
        location: { start: { line: 1, column: 4 }, end: { line: 1, column: 6 } }
      })
      assert.deepEqual(selected?.report.findings, [snapshot.report.findings[1]!])
      assert.deepEqual(selected?.excluded, [])
      assert.deepEqual(selected?.files, snapshot.files)
      assert.lengthOf(selected!.evaluationContext.traits, 1)
      assert.strictEqual(selected?.evaluationContext.traits[0]?.file.digest, version)
      const skipped = yield* inspect({ path: "excluded.md", trait: "example" })
      assert.deepEqual<unknown>(skipped?.excluded, [{ path: "excluded.md", trait: "example", by: "path" }])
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
        const { fs, path, root, client, evaluate, cache } = yield* setupDismissals
        yield* cache(["a.ts"], 0.5)
        const first = yield* evaluate()
        const decoded = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
        assert.deepEqual<unknown>(decoded.report?.inconclusive, {
          example: {
            assertion: "Check this.",
            range: [0.45, 0.55],
            segments: [{ path: "a.ts", reason: "applicability", scores: testScores(0.5, 0.1) }]
          }
        })
        const config = path.join(root, "traits.json")
        const original = yield* fs.readFileString(config)
        yield* fs.writeFileString(config, `{"models":{"decision":"openai/gpt"},"threshold":[0.5,0.5]}`)
        const second = yield* evaluate()
        const changed = yield* pipe(second.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
        assert.strictEqual(changed.report?.files[0]?.violations?.[0].id, 1)
        yield* fs.writeFileString(config, original)
        const rejected = yield* client.callTool({
          name: "dismiss",
          arguments: { dismissals: [{ id: 1, reason: "Stale" }] }
        })
        assert.deepEqual(rejected.structuredContent, {
          accepted: [],
          rejected: [1],
          rejectionReasons: { 1: "NoLongerApplicable" }
        })
      })
  )

  it.effect("reports uncertain adherence without a finding ID and reinterprets it from cache", () =>
    Effect.gen(function* () {
      const { fs, path, root, evaluate, cache } = yield* setupDismissals
      yield* cache(["a.ts"], 0.8, 0.49)
      const first = yield* evaluate()
      const decoded = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.deepEqual<unknown>(decoded.report?.files, [])
      assert.deepEqual<unknown>(decoded.report?.inconclusive, {
        example: {
          assertion: "Check this.",
          range: [0.45, 0.55],
          segments: [{ path: "a.ts", reason: "adherence", scores: testScores(0.8, 0.49) }]
        }
      })
      yield* fs.writeFileString(
        path.join(root, "traits.json"),
        `{"models":{"decision":"openai/gpt"},"threshold":[0.5,0.5]}`
      )
      const next = yield* evaluate()
      const changed = yield* pipe(next.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.strictEqual(changed.report?.files[0]?.violations?.[0].id, 1)
    })
  )

  it.effect("rejects a finding after moving or reformatting its trait document", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, evaluate, cache } = yield* setupDismissals
      yield* cache(["a.ts"])
      yield* evaluate()
      const dismiss = () =>
        client.callTool({ name: "dismiss", arguments: { dismissals: [{ id: 1, reason: "Encoded fixture" }] } })
      const file = path.join(root, "traits/example.md")
      const moved = path.join(root, "traits/moved.md")
      const content = yield* fs.readFileString(file)
      const stale = { accepted: [], rejected: [1], rejectionReasons: { 1: "Changed" } }
      yield* fs.rename(file, moved)
      const renamed = yield* dismiss()
      assert.deepEqual(renamed.structuredContent, stale)
      yield* fs.rename(moved, file)
      yield* fs.writeFileString(file, `${content}\n`)
      const reformatted = yield* dismiss()
      assert.deepEqual(reformatted.structuredContent, stale)
      yield* fs.writeFileString(file, content)
      const restored = yield* dismiss()
      assert.deepEqual(restored.structuredContent, { accepted: [1], rejected: [] })
    })
  )

  it.effect("limits dismissals to current, unchanged findings and persists accepted evidence", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, saved: stored, evaluate, cache } = yield* setupDismissals
      yield* cache(["a.ts"])
      const dismiss = (id: number) =>
        client.callTool({ name: "dismiss", arguments: { dismissals: [{ id, reason: "Encoded fixture" }] } })
      const first = yield* evaluate()
      const response = yield* pipe(first.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.strictEqual(response.report?.files[0]?.violations?.[0].id, 1)
      yield* evaluate()
      const expired = yield* dismiss(1)
      assert.deepEqual(expired.structuredContent, {
        accepted: [],
        rejected: [1],
        rejectionReasons: { 1: "UnknownOrExpired" }
      })
      const config = path.join(root, "traits.json")
      const original = yield* fs.readFileString(config)
      yield* fs.writeFileString(config, `{"models":{"decision":"openai/other"}}`)
      const switched = yield* dismiss(2)
      assert.deepEqual(switched.structuredContent, { accepted: [], rejected: [2], rejectionReasons: { 2: "Changed" } })
      yield* fs.writeFileString(config, original)
      yield* fs.writeFileString(path.join(root, "a.ts"), "changed")
      const changed = yield* dismiss(2)
      assert.deepEqual(changed.structuredContent, { accepted: [], rejected: [2], rejectionReasons: { 2: "Changed" } })
      yield* fs.writeFileString(path.join(root, "a.ts"), "export {}")
      yield* evaluate()
      const inspect = () =>
        client.callTool({ name: "inspect", arguments: { path: "a.ts" } }).pipe(
          Effect.flatMap((result) => pipe(result.structuredContent, S.decodeUnknownEffect(Mcp.Inspect.InspectResult))),
          Effect.map((result) => result.snapshot?.report.findings[0]?.verdict)
        )
      const violation = yield* inspect()
      const { Dismissed, Violation } = Report.Verdict.cases
      const fixture = Reason.make("Encoded fixture")
      assert.deepEqual(violation, Violation.make({ id: Report.FindingId.make(3), dismissible: true }))
      const accepted = yield* dismiss(3)
      const dismissed = yield* inspect()
      assert.deepEqual(dismissed, Dismissed.make({ reason: fixture }))
      assert.deepEqual(accepted.structuredContent, { accepted: [3], rejected: [] })
      const duplicate = yield* dismiss(3)
      assert.deepEqual(duplicate.structuredContent, {
        accepted: [],
        rejected: [3],
        rejectionReasons: { 3: "UnknownOrExpired" }
      })
      const saved = yield* stored
      assert.include(saved, '"dismissed":"Encoded fixture')
      assert.include(saved, '"adherence":0.1')
      const clean = yield* evaluate()
      assert.deepEqual(clean.structuredContent, {})
      const verbose = yield* client.callTool({ name: "evaluate", arguments: { verbose: true } })
      const detail = yield* pipe(verbose.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.deepEqual<unknown>(detail.report?.findings, [
        {
          path: "a.ts",
          trait: "example",
          scores: testScores(1, 0.1),
          threshold: [0.45, 0.55],
          verdict: Dismissed.make({ reason: fixture })
        }
      ])
      assert.isEmpty(detail.report!.files)
    })
  )

  it.effect("keeps IDs after a failed evaluation and accepts a retry only once", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, evaluate, cache } = yield* setupDismissals
      yield* cache(["a.ts"])
      yield* evaluate()
      const config = path.join(root, "traits.json")
      const original = yield* fs.readFileString(config)
      yield* fs.writeFileString(config, "invalid")
      const failed = yield* evaluate()
      assert.isTrue(failed.isError)
      yield* fs.writeFileString(config, original)

      const entry = { id: 1, reason: "Encoded fixture" }
      const duplicate = yield* client.callTool({ name: "dismiss", arguments: { dismissals: [entry, entry] } })
      assert.deepEqual(duplicate.structuredContent, {
        accepted: [],
        rejected: [1],
        rejectionReasons: { 1: "Duplicate" }
      })
      const responses = yield* Effect.all(
        Array.makeBy(2, () => client.callTool({ name: "dismiss", arguments: { dismissals: [entry] } })),
        { concurrency: "unbounded" }
      )
      assert.sameDeepMembers(
        Array.map(responses, (response) => response.structuredContent),
        [
          { accepted: [1], rejected: [] },
          { accepted: [], rejected: [1], rejectionReasons: { 1: "UnknownOrExpired" } }
        ]
      )
    })
  )

  it.effect("saves valid dismissals together and rejects stale, repeated and unknown IDs", () =>
    Effect.gen(function* () {
      const { fs, path, root, client, saved: stored, evaluate, cache } = yield* setupDismissals
      const files = ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts"]
      for (const file of files) yield* fs.writeFileString(path.join(root, file), "export {}")
      yield* cache(files)
      const batch = yield* evaluate()
      const { report } = yield* pipe(batch.structuredContent, S.decodeUnknownEffect(Mcp.Evaluate.EvaluateResult))
      assert.isDefined(report)
      const ids = Record.fromIterableWith(report.files, (file): [string, number | undefined] => [
        file.path,
        file.violations?.[0].id
      ])
      yield* fs.writeFileString(path.join(root, "b.ts"), "changed")
      yield* fs.remove(path.join(root, "f.ts"))
      yield* fs.symlink("missing-target", path.join(root, "f.ts"))
      yield* cache(files.slice(0, 4))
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
        rejected: [ids["b.ts"], ids["d.ts"], ids["e.ts"], ids["f.ts"], 999],
        rejectionReasons: {
          [ids["b.ts"]!]: "Changed",
          [ids["d.ts"]!]: "Duplicate",
          [ids["e.ts"]!]: "NoLongerApplicable",
          [ids["f.ts"]!]: "Unreadable",
          999: "UnknownOrExpired"
        }
      })
      const updated = yield* stored
      assert.include(updated, "First evidence")
      assert.include(updated, "Other evidence")
      assert.notInclude(updated, "Stale evidence")
      assert.notInclude(updated, "Duplicate")
    })
  )
})
