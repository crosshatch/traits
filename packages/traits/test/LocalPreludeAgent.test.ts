import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, pipe, String } from "effect"

import * as LocalPreludeAgent from "../local/LocalPreludeAgent.ts"
import { TraitPreludeStep } from "../Trait/TraitPrelude.ts"
import type { PreludeTask } from "../TraitRun/Prelude.ts"
import { runProcess } from "../util/process/runProcess.ts"
import { localPaths } from "./_localWorkspace.ts"
import { trait } from "./_memoryWorkspace.ts"

const task: PreludeTask = {
  trait: trait({ name: "unused-exports", subject: "TypeScript modules.", assertion: "Every export is used." }),
  file: "src/a.ts",
  steps: [TraitPreludeStep.make("search the rest of the project for callers of each export")]
}

/** Carries out the task with an agent that is a Node.js script of this source, run with these arguments, in a new workspace. */
const carryOutWith = Effect.fnUntraced(function* (
  script: string,
  options: { readonly args?: ReadonlyArray<string>; readonly timeoutSeconds?: number } = {}
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
  const file = path.join(root, "agent.mjs")
  yield* fs.writeFileString(file, script)
  const agent = yield* LocalPreludeAgent.make({
    command: process.execPath,
    args: [file, ...(options.args ?? [])],
    timeoutSeconds: options.timeoutSeconds ?? 30
  }).pipe(Effect.provide(localPaths(path.join(root, "traits"))))
  return yield* agent.carryOut(task)
})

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
           |    { type: "result", subtype: "success", is_error: false, result: "  args: " + process.argv.slice(2).join(" ") + ", asked: " + asked + "\\n", total_cost_usd: 0.25 }
           |  ]
           |  process.stdout.write(JSON.stringify(messages))
           |})`
        ),
        { args: ["-p"] }
      )
      expect(reply).toEqual({ found: "args: -p, asked: true", cost: 0.25 })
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
})
