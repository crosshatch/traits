import { stripVTControlCharacters } from "node:util"

import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Array, Console, Effect, FileSystem, pipe, Runtime, Schema as S, String } from "effect"
import { CliError } from "effect/cli"

import * as Agent from "../Agent/Agent.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"

const prompt = "Find 'callers'.\n$(echo literal)"
const run = Effect.fnUntraced(
  function* (agent: unknown) {
    const fs = yield* FileSystem.FileSystem
    const root = yield* fs.makeTempDirectoryScoped()
    yield* fs.writeFileString(`${root}/marker`, "root")
    const config = yield* pipe(
      {
        models: { decision: "openai/example" },
        ...(agent === undefined ? {} : { agent })
      },
      S.decodeUnknownEffect(TraitsConfig.TraitsConfig)
    )
    return yield* Agent.Agent.use((service) => service.run({ permission: "read", prompt })).pipe(
      Effect.provide(Agent.layer),
      Effect.provideService(TraitsSession.TraitsSession, { id: "parent-run", inherited: false }),
      Effect.provideService(GitRoot, { root, main: root }),
      Effect.provideService(TraitsConfig.CurrentTraitsConfig, config),
      Effect.result
    )
  },
  Effect.scoped,
  Effect.provide(NodeServices.layer)
)

describe("agent process", () => {
  it.effect("passes the current Traits session to the child process", () =>
    Effect.gen(function* () {
      const result = yield* run({
        command: process.execPath,
        args: ["-e", "console.log(process.env.TRAITS_SESSION_ID)"],
        read: []
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, "parent-run")
    })
  )

  it.effect("reads stdin in the project root and keeps diagnostics out of the reply", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const result = yield* run({
        command: process.execPath,
        args: [
          "-e",
          "const fs = require('node:fs'); console.error('log'); console.log(fs.readFileSync('marker', 'utf8'), process.argv[1], fs.readFileSync(0, 'utf8'))"
        ],
        read: ["read"],
        edit: ["edit"]
      }).pipe(
        Effect.provideService(Console.Console, {
          ...console,
          error: (line: string) => messages.push(String.trimStart(stripVTControlCharacters(line)))
        })
      )
      assert.deepEqual(messages, [`Agent (${process.execPath}) started`, "Agent finished"])
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, `root read ${prompt}`)
    })
  )

  it.effect("substitutes only a standalone prompt argument and closes stdin", () =>
    Effect.gen(function* () {
      const result = yield* run({
        command: process.execPath,
        args: [
          "-e",
          "console.log(process.argv[1], process.argv[2] + require('node:fs').readFileSync(0, 'utf8'))",
          "prefix{prompt}"
        ],
        read: ["{prompt}"]
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, `prefix{prompt} ${prompt}`)
    })
  )

  it.effect("captures multiline agent replies without interpreting events", () =>
    Effect.gen(function* () {
      const output = '  {"type":"result","result":"unchanged"}\r\nΔ\n'
      const result = yield* run({
        command: process.execPath,
        args: ["-e", "process.stdout.write(process.argv[1])", output]
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") assert.strictEqual(result.success, '{"type":"result","result":"unchanged"}\r\nΔ')
    })
  )

  it.effect("shows only the tail of failed agent diagnostics", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const result = yield* run({
        command: process.execPath,
        args: ["-e", "console.error('omitted' + 'x'.repeat(5000) + 'failure'); process.exitCode = 1"]
      }).pipe(
        Effect.provideService(Console.Console, {
          ...console,
          error: (line: string) => messages.push(line)
        })
      )
      assert.strictEqual(result._tag, "Failure")
      if (result._tag === "Failure") {
        assert.strictEqual(result.failure.message, "Agent exited with code 1.")
        const { reason } = result.failure
        assert.strictEqual(reason._tag, "NonZeroExit")
        if (reason._tag === "NonZeroExit") assert.strictEqual(reason.exitCode, 1)
      }
      const output = Array.join(messages, "\n")
      assert.include(output, "failure")
      assert.notInclude(output, "omitted")
    })
  )

  it.live("fails on missing configuration, spawn errors, nonzero exits, empty replies and timeouts", () =>
    Effect.gen(function* () {
      for (const [config, expectedReason] of [
        [undefined, "NotConfigured"],
        [{ command: "./missing" }, "ProcessFailed"],
        [{ command: process.execPath, args: ["-e", "console.log('partial'); process.exit(1)"] }, "NonZeroExit"],
        [{ command: process.execPath, args: ["-e", "console.log('  ')"] }, "EmptyReply"],
        [
          { command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"], timeout: "100 millis" },
          "TimedOut"
        ]
      ] as const) {
        const messages: Array<string> = []
        const result = yield* run(config).pipe(
          Effect.provideService(Console.Console, {
            ...console,
            error: (line: string) => messages.push(String.trimStart(stripVTControlCharacters(line)))
          })
        )
        assert.deepEqual(messages, config !== undefined ? [`Agent (${config.command}) started`, "Agent finished"] : [])
        assert.strictEqual(result._tag, "Failure")
        if (result._tag === "Failure") {
          const { reason } = result.failure
          assert.strictEqual(reason._tag, expectedReason)
          if (reason._tag === "ProcessFailed") assert.strictEqual(reason.cause._tag, "PlatformError")
          if (reason._tag === "TimedOut") assert.strictEqual(reason.cause._tag, "TimeoutError")
          assert.strictEqual(result.failure[Runtime.errorExitCode], 2)
          assert.strictEqual(CliError.getUserMessage(result.failure), result.failure.message)
        }
      }
    })
  )
})
