import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Path, pipe, String } from "effect"
import { HttpClient } from "effect/http"

import * as LocalPreludeAgent from "../local/LocalPreludeAgent.ts"
import type { PreludeAgentConfiguration } from "../local/TraitsConfig/PreludeAgentConfiguration.ts"
import * as TraitsConfig from "../local/TraitsConfig/TraitsConfig.ts"
import { TraitPreludeStep } from "../Trait/TraitPrelude.ts"
import { defaultPreludeAgent, TraitPreludeAgent } from "../Trait/TraitPreludeAgent.ts"
import { PreludeAgent, type PreludeTask } from "../TraitRun/Prelude.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { configText, localPaths } from "./_localWorkspace.ts"
import { trait } from "./_memoryWorkspace.ts"

const task: PreludeTask = {
  trait: trait({ name: "unused-exports", subject: "TypeScript modules.", assertion: "Every export is used." }),
  file: "src/a.ts",
  steps: [TraitPreludeStep.make("search the rest of the project for callers of each export")],
  agent: defaultPreludeAgent
}

/** Carries out the task with an agent that is a Node.js script of this source, run with these arguments, in a new workspace. */
const carryOutWith = Effect.fnUntraced(function* (
  script: string,
  options: {
    readonly kind?: PreludeAgentConfiguration["kind"]
    readonly args?: ReadonlyArray<string>
    readonly timeoutSeconds?: number
    readonly model?: string
    readonly prices?: PreludeAgentConfiguration["prices"]
  } = {}
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
  const file = path.join(root, "agent.mjs")
  yield* fs.writeFileString(file, script)
  const agent = yield* LocalPreludeAgent.make({
    [defaultPreludeAgent]: {
      kind: options.kind ?? "command",
      command: process.execPath,
      args: [file, ...(options.args ?? [])],
      timeoutSeconds: options.timeoutSeconds ?? 30,
      ...(options.model === undefined ? {} : { model: options.model }),
      prices: options.prices ?? {}
    }
  }).pipe(Effect.provide([localPaths(path.join(root, "traits")), offline]))
  return yield* agent.carryOut(task)
})

/** An HTTP client that fails every request, so no test reaches the network for prices. */
const offline = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make(() => Effect.die("The tests do not reach the network."))
)

/** Prints these values as claude -p prints its messages with --output-format stream-json: one JSON value a line. */
const printing = (...values: ReadonlyArray<unknown>) =>
  `process.stdout.write(${JSON.stringify(
    pipe(
      values,
      Array.map((value) => JSON.stringify(value)),
      Array.join("\n")
    )
  )})`

const success = { type: "result", subtype: "success", is_error: false }

// The clock is the real one, so an agent can run past its time.
layer(NodeServices.layer, { excludeTestServices: true })((it) => {
  it.effect("gives the task on standard input, and reads what was found and its cost from the last result", () =>
    Effect.gen(function* () {
      const reply = yield* carryOutWith(
        String.stripMargin(
          `|let input = ""
           |process.stdin.on("data", (chunk) => (input += chunk))
           |process.stdin.on("end", () => {
           |  const asked = input.includes("File being checked, relative to the current directory: src/a.ts")
           |  const messages = [
           |    { type: "system", subtype: "init" },
           |    { type: "result", subtype: "success", is_error: false, result: "  args: " + process.argv.slice(2).join(" ") + ", asked: " + asked + "\\n", total_cost_usd: 0.25, usage: { input_tokens: 3, cache_read_input_tokens: 600, cache_creation_input_tokens: 7000, output_tokens: 40 } }
           |  ]
           |  process.stdout.write(JSON.stringify(messages))
           |})`
        ),
        // A cost the agent reports is kept, so the model's price is not fetched.
        { args: ["-p"], model: "claude-test" }
      )
      expect(reply).toEqual({
        found: "args: -p, asked: true",
        cost: { dollars: 0.25, basis: "reported" },
        tokens: { input: 3, cacheRead: 600, cacheWrite: 7000, output: 40 }
      })
      const plain = yield* carryOutWith(`console.log("a has no callers")`)
      expect(plain).toEqual({ found: "a has no callers" })
    })
  )

  it.effect("leaves the trait not assessed when the result reports an error, whatever the exit code", () =>
    Effect.gen(function* () {
      const failed = yield* Effect.flip(
        carryOutWith(
          `${printing({ type: "system" }, { ...success, is_error: true, result: "API Error: 529 Overloaded" })}; process.exitCode = 1`
        )
      )
      expect(failed.reason).toBe("The agent reported an error (success): API Error: 529 Overloaded")
      const outOfTurns = yield* Effect.flip(
        carryOutWith(printing({ type: "result", subtype: "error_max_turns", is_error: false }))
      )
      expect(outOfTurns.reason).toBe("The agent reported an error (error_max_turns).")
    })
  )

  it.effect("runs codex exec with the task on standard input, and reads its last message and the tokens it used", () =>
    Effect.gen(function* () {
      const reply = yield* carryOutWith(
        String.stripMargin(
          `|import { writeFileSync } from "node:fs"
           |const [json, flag, file, dash] = process.argv.slice(2)
           |let input = ""
           |process.stdin.on("data", (chunk) => (input += chunk))
           |process.stdin.on("end", () => {
           |  const asked = input.includes("File being checked, relative to the current directory: src/a.ts")
           |  writeFileSync(file, "  " + [json, flag, dash].join(" ") + ", asked: " + asked + "\\n")
           |  for (const event of [
           |    { type: "thread.started", thread_id: "a" },
           |    { type: "item.completed", item: { id: "item_0", type: "error", message: "A deprecated setting." } },
           |    { type: "turn.completed", usage: { input_tokens: 18000, cached_input_tokens: 12000, output_tokens: 30, reasoning_output_tokens: 20 } }
           |  ]) console.log(JSON.stringify(event))
           |})`
        ),
        { kind: "codex", model: "gpt-test", prices: { "gpt-test": { input: 2, cacheRead: 0.5, output: 10 } } }
      )
      expect(reply).toEqual({
        found: "--json --output-last-message -, asked: true",
        tokens: { input: 6000, cacheRead: 12000, cacheWrite: 0, output: 30 },
        // 6,000 at $2, 12,000 at $0.50, and 30 at $10 a million tokens.
        cost: { dollars: 0.0183, basis: "priced" }
      })
    })
  )

  it.effect("leaves the trait not assessed when codex fails, does not finish its turn, or writes no last message", () =>
    Effect.gen(function* () {
      const failed = yield* Effect.flip(
        carryOutWith(
          `${printing({ type: "turn.started" }, { type: "turn.failed", error: { message: "You've hit your usage limit." } })}; process.exitCode = 1`,
          { kind: "codex" }
        )
      )
      expect(failed.reason).toBe("The agent exited with 1: You've hit your usage limit.")
      const unfinished = yield* Effect.flip(
        carryOutWith(printing({ type: "turn.started" }, { type: "error", message: "Reconnecting... 1/5" }), {
          kind: "codex"
        })
      )
      expect(unfinished.reason).toBe("The agent did not finish its turn: Reconnecting... 1/5")
      const silent = yield* Effect.flip(
        carryOutWith(
          printing({ type: "turn.completed", usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1 } }),
          { kind: "codex" }
        )
      )
      expect(silent.reason).toBe("The agent wrote no last message.")
    })
  )

  it.effect("stops an agent that runs past its time, with every process it started", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const pidFile = path.join(directory, "helper.pid")
      // The agent ignores SIGTERM, and starts a helper that would outlive it.
      const error = yield* Effect.flip(
        carryOutWith(
          String.stripMargin(
            `|import { spawn } from "node:child_process"
             |import { writeFileSync } from "node:fs"
             |process.on("SIGTERM", () => {})
             |const helper = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" })
             |writeFileSync(${JSON.stringify(pidFile)}, String(helper.pid))
             |setInterval(() => {}, 1000)`
          ),
          { timeoutSeconds: 1 }
        )
      )
      expect(error.reason).toBe("The agent took longer than 1 seconds.")
      const helper = yield* fs.readFileString(pidFile)
      const alive = yield* runProcess({
        command: process.execPath,
        args: ["-e", `try { process.kill(${helper}, 0); process.exit(0) } catch { process.exit(1) }`],
        cwd: directory
      })
      expect(alive.exitCode).toBe(1)
    })
  )

  it.effect("carries out each task with the agent it names, and turns away one that is not configured", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
      const saying = (found: string): PreludeAgentConfiguration => ({
        kind: "command",
        command: process.execPath,
        args: ["-e", `console.log(${JSON.stringify(found)})`],
        timeoutSeconds: 30,
        prices: {}
      })
      const claude = TraitPreludeAgent.make("claude")
      const carryOutAs = (config: Parameters<typeof LocalPreludeAgent.layer>[0], agent: TraitPreludeAgent) =>
        PreludeAgent.use((given) => given.carryOut({ ...task, agent })).pipe(
          Effect.provide(LocalPreludeAgent.layer(config)),
          Effect.provide([localPaths(path.join(root, "traits")), offline])
        )
      const both = { prelude: saying("found by codex"), preludeAgents: { [claude]: saying("found by claude") } }
      const byDefault = yield* carryOutAs(both, defaultPreludeAgent)
      expect(byDefault).toEqual({ found: "found by codex" })
      const byClaude = yield* carryOutAs(both, claude)
      expect(byClaude).toEqual({ found: "found by claude" })
      const unknown = yield* Effect.flip(carryOutAs(both, TraitPreludeAgent.make("psql")))
      expect(unknown.reason).toBe(
        "No agent named psql is configured. Configure it under preludeAgents in traits/config.json, or name another under preludeAgent in the trait."
      )
      const noDefault = yield* Effect.flip(carryOutAs({ preludeAgents: both.preludeAgents }, defaultPreludeAgent))
      expect(noDefault.reason).toBe(
        "No agent is available to carry out preludes. Configure one under prelude in traits/config.json."
      )
    })
  )

  it.effect("reads named agents from traits/config.json, and rejects one named default", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const traits = yield* fs.makeTempDirectoryScoped()
      const load = (preludeAgents: unknown) =>
        fs
          .writeFileString(path.join(traits, "config.json"), configText({ preludeAgents }))
          .pipe(Effect.andThen(TraitsConfig.load), Effect.provide(localPaths(traits)))
      const config = yield* load({ claude: { command: "claude" } })
      expect(config.preludeAgents).toMatchObject({ claude: { kind: "command", command: "claude", args: [] } })
      const error = yield* Effect.flip(load({ default: { command: "claude" } }))
      // The same agent loads under any other name, so it is the name that is turned away.
      expect(error).toMatchObject({ _tag: "StorageError", reason: { _tag: "Malformed" } })
    })
  )
})
