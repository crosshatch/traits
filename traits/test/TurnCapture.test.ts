import { fileURLToPath } from "node:url"

import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Array, Context, Effect, FileSystem, Path, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as ClaudeTranscript from "../_util/ClaudeTranscript.ts"
import * as OpenCode from "../opencode.ts"
import * as Trait from "../Trait.ts"

const launcher = fileURLToPath(new URL("../bin.ts", import.meta.url))
const effectUrl = new URL("../../node_modules/effect/dist/index.js", import.meta.url).href
const aiUrl = new URL("../../node_modules/effect/dist/ai/index.js", import.meta.url).href

const stored = Trait.Trait.make({
  name: Trait.TraitName.make("pipe-layer-constructors"),
  subject: Trait.TraitSubject.make("Layers built from a construction effect."),
  assertion: Trait.TraitAssertion.make("Pipe the construction effect into the layer constructor."),
  purpose: Trait.TraitPurpose.make("Keep construction logic unnested.")
})

const request = "layerBridge should be made by piping off the construction effect"

const user = (content: unknown) => JSON.stringify({ type: "user", message: { role: "user", content } })
const assistant = (content: unknown) => JSON.stringify({ type: "assistant", message: { role: "assistant", content } })

const edited = [
  user("An earlier request."),
  assistant([{ type: "tool_use", name: "mcp__traits__derive_trait" }]),
  JSON.stringify({ type: "attachment" }),
  "not json",
  user(request),
  assistant([{ type: "tool_use", name: "Edit" }]),
  user([{ type: "tool_result", content: "ok" }]),
  assistant([{ type: "text", text: "Done." }])
]

it("reads the last typed prompt and whether derive_trait followed it from a Claude Code transcript", () => {
  expect(ClaudeTranscript.lastTurn(Array.join(edited, "\n"))).toEqual({ userMessages: [request], captured: false })
  expect(
    ClaudeTranscript.lastTurn(
      Array.join([...edited, assistant([{ type: "tool_use", name: "mcp__traits__derive_trait" }])], "\n")
    )
  ).toEqual({ userMessages: [request], captured: true })
  expect(ClaudeTranscript.lastTurn("")).toEqual({ userMessages: [], captured: false })
})

it.effect(
  "drafts turn candidates from the CLI and blocks a Claude Code stop that skipped capture",
  Effect.fn("test.TurnCapture.cli")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "traits-turn-capture-" })
    yield* spawner.exitCode(ChildProcess.make("git", ["init", "--quiet"], { cwd }))
    yield* fs.makeDirectory(path.join(cwd, ".agents", "traits"), { recursive: true })
    yield* fs.writeFileString(path.join(cwd, ".agents", "traits", `${stored.name}.md`), Trait.serialize(stored))
    // An unreadable trait must not stop a draft; the server reports it separately.
    yield* fs.writeFileString(path.join(cwd, ".agents", "traits", "unreadable.md"), "not a trait")
    yield* fs.writeFileString(
      path.join(cwd, "traits.ts"),
      String.stripMargin(`
      |import { Effect, Layer, Stream } from ${JSON.stringify(effectUrl)};
      |import { DecisionModel, LanguageModel, OpenAiStructuredOutput } from ${JSON.stringify(aiUrl)};
      |const proposedTrait = ${JSON.stringify(stored)};
      |export default {
      |  layerDecisionModel: Layer.effect(DecisionModel.DecisionModel, DecisionModel.make({
      |    decide: () => Effect.die("unused")
      |  })),
      |  layerLanguageModel: Layer.effect(LanguageModel.LanguageModel, LanguageModel.make({
      |    generateText: (request) => Effect.succeed([{
      |      type: "text",
      |      text: JSON.stringify({
      |        candidates: JSON.stringify(request.prompt).includes(${JSON.stringify(request)})
      |          ? [{ evidence: ${JSON.stringify(request)}, proposedTrait }]
      |          : []
      |      })
      |    }]),
      |    streamText: () => Stream.empty,
      |    codecTransformer: OpenAiStructuredOutput.toCodecOpenAI
      |  }))
      |};
      `)
    )
    const run = (args: ReadonlyArray<string>, stdin: string) =>
      spawner
        .string(
          ChildProcess.make(process.execPath, [launcher, ...args], {
            cwd,
            stdin: Stream.make(stdin).pipe(Stream.encodeText)
          })
        )
        .pipe(Effect.map(String.trim))

    const capture = (userMessages: ReadonlyArray<string>) =>
      run(["capture"], JSON.stringify({ userMessages })).pipe(Effect.map((output) => JSON.parse(output)))
    const drafted = yield* capture([request])
    expect(drafted.candidates).toEqual([{ evidence: request, proposedTrait: stored, existingTrait: stored.name }])
    expect(drafted.message).toContain("call derive_trait for each one")
    expect(drafted.message).toContain(stored.name)

    const nothing = yield* capture(["Thanks."])
    expect(nothing).toEqual({ candidates: [] })

    const transcript = path.join(cwd, "transcript.jsonl")
    yield* fs.writeFileString(transcript, Array.join(edited, "\n"))
    const stop = (input: object) =>
      run(["hook", "claude-code-stop"], JSON.stringify({ transcript_path: transcript, ...input }))
    const blocked = yield* stop({ stop_hook_active: false })
    expect(JSON.parse(blocked)).toEqual({ decision: "block", reason: drafted.message })
    // Claude Code is already continuing from a Stop hook, so a second follow-up would loop.
    const continuing = yield* stop({ stop_hook_active: true })
    expect(continuing).toBe("")
    yield* fs.writeFileString(
      transcript,
      Array.join([...edited, assistant([{ type: "tool_use", name: "mcp__traits__derive_trait" }])], "\n")
    )
    const captured = yield* stop({})
    expect(captured).toBe("")
  }, Effect.provide(NodeServices.layer))
)

type Synthetic = Parameters<OpenCode.Context["session"]["synthetic"]>[0]

const turnEnded = Effect.fnUntraced(function* (
  messages: ReadonlyArray<OpenCode.Message>,
  capture: OpenCode.Capture,
  parentID?: string
) {
  const sent: Array<Synthetic> = []
  const ended = { data: { sessionID: "ses_1" } }
  const dispose = OpenCode.make(capture).setup({
    event: {
      // A duplicate event for the same turn must not send a second follow-up.
      subscribe: () => Stream.toAsyncIterableWith(Stream.make(ended, ended), Context.empty())
    },
    session: {
      get: () => Promise.resolve({ parentID, location: { directory: "/project" } }),
      context: () => Promise.resolve(messages),
      synthetic: (input) => Promise.resolve(sent.push(input))
    }
  })
  // The plugin handles events in the background and reports nothing when it sends no follow-up.
  yield* Effect.sleep("20 millis")
  dispose()
  return sent
})

const edit = { type: "assistant", id: "msg_3", content: [{ type: "tool", name: "edit" }] }
const earlier: ReadonlyArray<OpenCode.Message> = [
  { type: "user", id: "msg_0", text: "An earlier request." },
  { type: "assistant", id: "msg_1", content: [{ type: "tool", name: "execute", state: { input: "derive_trait" } }] },
  { type: "idle", id: "msg_2" }
]
const prompted: ReadonlyArray<OpenCode.Message> = [...earlier, { type: "user", id: "msg_5", text: request }, edit]

it.live(
  "sends an OpenCode agent back with drafted candidates only when a user turn skipped capture",
  Effect.fn("test.TurnCapture.opencode")(function* () {
    const calls: Array<[string, ReadonlyArray<string>]> = []
    const capture: OpenCode.Capture = (directory, userMessages) => {
      calls.push([directory, userMessages])
      return Promise.resolve({ candidates: [{}], message: "follow up" })
    }
    const skipped = yield* turnEnded([...prompted, { type: "idle", id: "msg_6" }], capture)
    expect(skipped).toEqual([{ sessionID: "ses_1", text: "follow up", description: "Traits: 1 capture candidate" }])
    expect(calls).toEqual([["/project", [request]]])

    // Already captured, a subagent session, a turn without a user message, and a turn with nothing to capture.
    const derived = { type: "assistant", id: "msg_7", content: [{ type: "tool", state: { input: "derive_trait" } }] }
    const quiet = yield* Effect.all(
      [
        turnEnded([...prompted, derived], capture),
        turnEnded(prompted, capture, "ses_parent"),
        turnEnded([...earlier, { type: "synthetic", id: "msg_8", text: "follow up" }, edit], capture),
        turnEnded(prompted, () => Promise.resolve({ candidates: [] }))
      ],
      { concurrency: "unbounded" }
    )
    expect(quiet).toEqual([[], [], [], []])
    expect(calls).toHaveLength(1)

    const failed = yield* turnEnded(prompted, () => Promise.reject(new Error("no API key")))
    expect(failed).toMatchObject([{ sessionID: "ses_1", resume: false, description: "Traits: capture hook failed" }])
    expect(failed[0]?.text).toContain("no API key")
  })
)
