import { stripVTControlCharacters } from "node:util"

import { NodeServices } from "@effect/platform-node"
import { assert, describe, it } from "@effect/vitest"
import { Array, Cause, Console, Effect, FileSystem, Layer, pipe, Runtime, Schema as S, String, Tracer } from "effect"
import { CliError } from "effect/cli"

import * as Agent from "../Agent/index.ts"
import { Verbose } from "../Cli/Flags.ts"
import * as Progress from "../Cli/Progress.ts"
import { GitRoot } from "../Git/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TestTracer from "./TestTracer.ts"

const prompt = "Find 'callers'.\n$(echo literal)"
const agentLayer = (agent?: typeof TraitsConfig.AgentConfig.Encoded) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped()
      yield* fs.writeFileString(`${root}/marker`, "root")
      return yield* pipe(
        {
          models: { decision: "openai/example" },
          ...(agent === undefined ? {} : { agent })
        },
        S.decodeEffect(TraitsConfig.TraitsConfig),
        Effect.map((config) =>
          Agent.layer.pipe(
            Layer.provide([
              Layer.succeed(TraitsSession.TraitsSession, { id: "parent-run", nested: false }),
              Layer.succeed(GitRoot, { root, main: root }),
              Layer.succeed(TraitsConfig.CurrentTraitsConfig, config)
            ])
          )
        )
      )
    })
  ).pipe(Layer.provide(NodeServices.layer))

const run = Effect.fnUntraced(function* (
  agent: typeof TraitsConfig.AgentConfig.Encoded | undefined,
  progress?: boolean
) {
  const invoke = Agent.Agent.use((service) => service.run({ permission: "read", prompt }))
  return yield* Effect.gen(function* () {
    const service = yield* Agent.Agent
    const before = yield* service.wasSpawned
    assert.isFalse(before)
    const result = yield* Effect.result(progress === true ? invoke.pipe(Progress.checks) : invoke)
    return yield* service.wasSpawned.pipe(Effect.map((spawned) => ({ result, spawned })))
  }).pipe(Effect.provide(agentLayer(agent)))
})

describe("agent process", () => {
  it.effect("forwards stderr lines only for a foreground agent", () =>
    Effect.gen(function* () {
      const read = Agent.Agent.use((service) => service.run({ permission: "read", prompt }))
      const normal = yield* read.pipe(Progress.withAgentProgress, Effect.provideService(Verbose, false))
      const verbose = yield* read.pipe(Progress.withAgentProgress, Effect.provideService(Verbose, true))
      const background = yield* read.pipe(Progress.checks, Effect.provideService(Verbose, true))
      const plain = yield* read
      assert.strictEqual(normal, "forwarded")
      assert.strictEqual(verbose, "forwarded")
      assert.strictEqual(background, "silent")
      assert.strictEqual(plain, "silent")
    }).pipe(
      Effect.provideService(Agent.Agent, {
        displayName: () => "test",
        wasSpawned: Effect.succeed(false),
        run: () => Agent.AgentLog.pipe(Effect.map((log) => (log === undefined ? "silent" : "forwarded")))
      })
    )
  )

  it.effect("tracks each launch independently of session spending", () => {
    const { tracer, attributes } = TestTracer.make()
    return Effect.gen(function* () {
      const service = yield* Agent.Agent
      yield* service.run({ permission: "read", prompt })
      assert.strictEqual(attributes("Agent.run")?.get("traits.agent.spawned"), true)
      const denied = yield* Effect.flip(service.run({ permission: "edit", prompt }))
      assert.instanceOf(denied, Agent.AgentError)
      assert.strictEqual(denied.reason._tag, "NotConfigured")
      assert.strictEqual(attributes("Agent.run")?.get("traits.agent.spawned"), false)
      const spawned = yield* service.wasSpawned
      assert.isTrue(spawned)
    }).pipe(
      Effect.provide(agentLayer({ command: process.execPath, args: ["-e", "console.log(1)"] })),
      Effect.provideService(Tracer.Tracer, tracer)
    )
  })

  it.effect("passes the current Traits session to the child process", () =>
    Effect.gen(function* () {
      const { result, spawned } = yield* run({
        command: process.execPath,
        args: ["-e", "console.log(process.env.TRAITS_SESSION_ID)"],
        read: []
      })
      assert.isTrue(spawned)
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") {
        assert.strictEqual(result.success, "parent-run")
      }
    })
  )

  it.effect("reads stdin in the project root and keeps diagnostics out of the reply", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const { result } = yield* run({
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
          error: (line: string) => messages.push(pipe(line, stripVTControlCharacters, String.trimStart))
        })
      )
      assert.isEmpty(messages)
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") {
        assert.strictEqual(result.success, `root read ${prompt}`)
      }
    })
  )

  it.effect("marks a foreground agent's stderr lines and drops blank ones", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const reply = yield* Agent.Agent.use((service) => service.run({ permission: "read", prompt })).pipe(
        Progress.withAgentProgress,
        Effect.provideService(Verbose, false),
        Effect.provide(
          agentLayer({
            command: process.execPath,
            args: [
              "-e",
              "process.stderr.write('\\u001B[2m→ Read note.txt\\u001B[0m\\n\\n  nested'); console.log('reply')"
            ]
          })
        ),
        Effect.provideService(Console.Console, {
          ...console,
          error: (line: string) => messages.push(pipe(line, stripVTControlCharacters, String.trimStart))
        })
      )
      assert.strictEqual(reply, "reply")
      assert.deepStrictEqual(Array.filter(messages, String.startsWith("│")), ["│ → Read note.txt", "│   nested"])
    })
  )

  it.effect("substitutes only a standalone prompt argument and closes stdin", () =>
    Effect.gen(function* () {
      const { result } = yield* run({
        command: process.execPath,
        args: [
          "-e",
          "console.log(process.argv[1], process.argv[2] + require('node:fs').readFileSync(0, 'utf8'))",
          "prefix{prompt}"
        ],
        read: ["{prompt}"]
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") {
        assert.strictEqual(result.success, `prefix{prompt} ${prompt}`)
      }
    })
  )

  it.effect("captures multiline agent replies without interpreting events", () =>
    Effect.gen(function* () {
      const { result } = yield* run({
        command: process.execPath,
        args: ["-e", "process.stdout.write(process.argv[1])", '  {"type":"result","result":"unchanged"}\r\nΔ\n']
      })
      assert.strictEqual(result._tag, "Success")
      if (result._tag === "Success") {
        assert.strictEqual(result.success, '{"type":"result","result":"unchanged"}\r\nΔ')
      }
    })
  )

  it.effect("shows only the tail of failed agent diagnostics", () =>
    Effect.gen(function* () {
      const messages: Array<string> = []
      const { result } = yield* run(
        {
          command: process.execPath,
          args: ["-e", "console.error('omitted' + 'x'.repeat(5000) + 'failure'); process.exitCode = 1"]
        },
        true
      ).pipe(
        Effect.provideService(Console.Console, {
          ...console,
          error: (line: string) => messages.push(line)
        })
      )
      assert.strictEqual(result._tag, "Failure")
      if (result._tag === "Failure") {
        assert.strictEqual(result.failure.message, "Agent exited with code 1.")
        assert.instanceOf(result.failure, Agent.AgentError)
        const { reason } = result.failure
        assert.strictEqual(reason._tag, "NonZeroExit")
        if (reason._tag === "NonZeroExit") {
          assert.strictEqual(reason.exitCode, 1)
        }
      }
      const output = Array.join(messages, "\n")
      assert.include(output, "failure")
      assert.notInclude(output, "omitted")
    })
  )

  it.live("treats an infinite timeout as no deadline", () =>
    Effect.gen(function* () {
      const { tracer, attributes } = TestTracer.make()
      const { result } = yield* run({
        command: process.execPath,
        args: ["-e", "console.log('done')"],
        timeout: "Infinity"
      }).pipe(Effect.provideService(Tracer.Tracer, tracer))
      assert.strictEqual(result._tag, "Success")
      assert.isFalse(attributes("Agent.run")?.has("traits.agent.timeout_ms"))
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
          "TimeoutError"
        ]
      ] as const) {
        const messages: Array<string> = []
        const { tracer, attributes } = TestTracer.make()
        const { result, spawned } = yield* run(config, true).pipe(
          Effect.provideService(Tracer.Tracer, tracer),
          Effect.provideService(Console.Console, {
            ...console,
            error: (line: string) => messages.push(pipe(line, stripVTControlCharacters, String.trimStart))
          })
        )
        assert.strictEqual(spawned, expectedReason !== "NotConfigured" && expectedReason !== "ProcessFailed")
        const agent = attributes("Agent.run")
        assert.strictEqual(agent?.get("traits.agent.permission"), "read")
        assert.strictEqual(agent?.get("traits.agent.spawned"), spawned)
        assert.strictEqual(agent?.get("traits.agent.timeout_ms"), expectedReason === "TimeoutError" ? 100 : undefined)
        assert.deepEqual(messages, config !== undefined ? [`Agent (${config.command}) started`, "Agent finished"] : [])
        assert.strictEqual(result._tag, "Failure")
        if (result._tag === "Failure") {
          if (Cause.isTimeoutError(result.failure)) {
            assert.strictEqual(result.failure._tag, expectedReason)
            assert.include(result.failure.message, "100ms")
            continue
          }
          const { reason } = result.failure
          assert.strictEqual(reason._tag, expectedReason)
          if (reason._tag === "ProcessFailed") {
            assert.strictEqual(reason.cause._tag, "PlatformError")
          }
          assert.strictEqual(result.failure[Runtime.errorExitCode], 2)
          assert.strictEqual(CliError.getUserMessage(result.failure), result.failure.message)
        }
      }
    })
  )
})
