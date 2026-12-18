import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Console, Effect, Fiber, FileSystem, Layer, Path, Runtime, Schema as S, Stream } from "effect"
import { Command } from "effect/cli"
import { Digest as CryptoDigest } from "effect/crypto"
import { TestClock } from "effect/testing"

import * as Agent from "../Agent/Agent.ts"
import * as ClaudeOutput from "../Agent/ClaudeOutput.ts"
import { evaluate } from "../Cli/commands/evaluate.ts"
import * as FixProgress from "../Cli/FixProgress.ts"
import * as Report from "../Report/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Trait from "../Trait/index.ts"
import * as Digest from "../util/Digest.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Registry from "./Registry.ts"
import * as TempRepo from "./TempRepo.ts"

const incomplete = {
  path: "other.ts",
  incomplete: [{ trait: "example", reason: { _tag: "BudgetExhausted" } }]
} as const
const report = S.decodeEffect(Report.Report)({
  files: [incomplete, { path: "file.ts", violations: [{ trait: "example", adherence: 0.1, threshold: 0.5 }] }],
  guidance: { example: { purpose: "Explain why.", assertion: "Check this." } }
})

describe("evaluate --fix", () => {
  it.effect("sends the full report once to the edit command in the workspace", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* TempRepo.make({ "file.ts": "before" })
      const findings = yield* report
      const workspace = TempRepo.layer(root, {
        agent: {
          command: process.execPath,
          args: [
            "-e",
            "const fs = require('node:fs'); fs.appendFileSync('file.ts', fs.readFileSync(0)); console.log(process.argv[1])"
          ],
          edit: ["edited"]
        }
      })
      const reply = yield* FixProgress.run(findings).pipe(Effect.provide(Agent.layer.pipe(Layer.provide(workspace))))
      const content = yield* fs.readFileString(`${root}/file.ts`)
      const prompt = yield* Report.toPrompt(findings)
      assert.strictEqual(reply, "edited")
      assert.strictEqual(content, `before${prompt}`)
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  )

  it.effect("uses verification for the command exit status and never edits twice", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const trait = yield* S.decodeEffect(Trait.Trait)({
        name: "example",
        purpose: "Example",
        assertion: "Avoid bad.",
        content: "bad"
      })
      const frontmatter = yield* JsonString.stringifyUnknownEffect(trait)
      const version = yield* Digest.digest(Trait.Trait)(trait)
      const digest = yield* Digest.digest(S.String)("bad")
      const state = yield* JsonString.stringifyUnknownEffect({
        traits: { example: version },
        files: { "file.ts": { digest, traits: { example: { threshold: 0.5, segments: [{ adherence: 0.1 }] } } } }
      })
      // A clean edit stops matching, an unchanged file hits the cache, and a
      // changed match requires a fresh decision from the offline HTTP stub.
      for (const [after, expected] of [
        ["good", 0],
        ["bad", 1],
        ["still bad", 2]
      ] as const) {
        const config = yield* JsonString.stringifyUnknownEffect({
          models: { decision: "openai/example" },
          include: ["file.ts"],
          agent: {
            command: process.execPath,
            args: [
              "-e",
              "const fs = require('node:fs'); fs.readFileSync(0); fs.appendFileSync('edits', 'x'); fs.writeFileSync('file.ts', process.argv[1]); console.log('Done')"
            ],
            edit: [after]
          }
        })
        const root = yield* TempRepo.make({
          "traits.json": config,
          "traits.state": state,
          "file.ts": "bad",
          ".env": "OPENAI_API_KEY=test",
          "traits/example.md": `---\n${frontmatter}\n---\n`
        })
        const result = yield* Command.runWith(evaluate, { version: "test" })([
          "--fix",
          "--budget",
          "1",
          "--dotenv",
          path.join(root, ".env")
        ]).pipe(
          Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) }),
          Effect.match({ onFailure: Runtime.getErrorExitCode, onSuccess: () => 0 })
        )
        const edits = yield* fs.readFileString(path.join(root, "edits"))
        assert.strictEqual(edits, "x")
        assert.strictEqual(result, expected)
      }
    }).pipe(
      Effect.scoped,
      Effect.provide([
        NodeServices.layer,
        CryptoDigest.layerWebCrypto,
        Registry.layerLatest("0.0.1"),
        DefaultSegmenter.layer
      ])
    )
  )

  it.effect("skips incomplete-only runs and propagates agent failures", () => {
    const error = new Agent.AgentError({ message: "edit disabled" })
    return Effect.gen(function* () {
      const findings = yield* report
      const unfinished = yield* S.decodeEffect(Report.Report)({ files: [incomplete], guidance: {} })
      const skipped = yield* FixProgress.run(unfinished)
      assert.isUndefined(skipped)
      const failure = yield* Effect.flip(FixProgress.run(findings))
      assert.strictEqual(failure, error)
    }).pipe(
      Effect.provideService(Agent.Agent, {
        run: () => error
      })
    )
  })
})

describe("fix progress", () => {
  it.effect("reads split Claude events without exposing tool inputs or intermediate text", () =>
    Effect.gen(function* () {
      const tools: Array<string> = []
      const output = Stream.make(
        '{"type":"system"}\n{"type":"assi',
        'stant","message":{"content":[{"type":"text","text":"private"},{"type":"tool_use","name":"Read","input":{"file_path":"private"}},{"type":"tool_use","name":"Edit"},',
        '{"type":"tool_use","name":"Grep"},{"type":"tool_use","name":"Glob"},{"type":"tool_use","name":"Write"},{"type":"tool_use","name":"Unknown"}]}}\n',
        '{"type":"result","is_error":false,"result":"Done"}'
      )
      const result = yield* ClaudeOutput.read(output, (name) => tools.push(name))
      assert.deepEqual(tools, ["read", "edit", "search", "search", "edit"])
      assert.deepEqual(result, { reply: "Done", failed: false })
      const failure = yield* ClaudeOutput.read(
        Stream.make('{"type":"result","is_error":true,"errors":["Denied"]}'),
        () => {}
      )
      assert.deepEqual(failure, { reply: "Denied", failed: true })
    })
  )

  it.effect("reports only affected files and stops the timer when the agent finishes", () =>
    Effect.gen(function* () {
      const findings = yield* report
      const messages: Array<string> = []
      const fiber = yield* FixProgress.run(findings).pipe(
        Effect.provideService(Agent.Agent, {
          run: ({ onTool }) => {
            for (const activity of ["read", "search", "search", "edit", "edit"] as const) onTool?.(activity)
            return Effect.sleep("12 seconds").pipe(Effect.as("Done"))
          }
        }),
        Effect.provideService(Console.Console, { ...console, error: (line: string) => messages.push(line) }),
        Effect.forkChild
      )
      yield* TestClock.adjust("30 seconds")
      yield* Fiber.join(fiber)
      assert.deepEqual(messages, [
        "Running fix agent for 1 violation across 1 file…",
        "Fix agent running (10s) · Tool calls: read 1 · search 2 · edit 2",
        "Fix agent finished (12s) · Tool calls: read 1 · search 2 · edit 2"
      ])
      const unfinished = yield* S.decodeEffect(Report.Report)({ files: [incomplete], guidance: {} })
      assert.include(FixProgress.summary(findings, unfinished), "Verification incomplete")
      assert.strictEqual(FixProgress.summary(findings, undefined), "Violations before fixes: 1. After: 0.")
    })
  )
})
