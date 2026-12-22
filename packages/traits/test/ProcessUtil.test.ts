import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, Redacted, String } from "effect"
import { ChildProcess } from "effect/process"

import * as ProcessUtil from "../util/ProcessUtil.ts"

layer(NodeServices.layer)("ProcessUtil.run", (it) => {
  it.effect("keeps full stdout, the stderr tail and the exit code while draining both pipes", () =>
    Effect.gen(function* () {
      const command = ChildProcess.make(process.execPath, [
        "-e",
        "process.stderr.write('x'.repeat(256 * 1024) + ' end\\n'); process.stdout.write(' raw\\0data\\n'); process.exitCode = 7"
      ])
      const result = yield* ProcessUtil.run(command)
      assert.strictEqual(result.exitCode, 7)
      assert.strictEqual(result.stdout, " raw\0data\n")
      assert.strictEqual(result.stderr, `${String.repeat("x", 4096 - 5)} end\n`)
      const limited = yield* ProcessUtil.run(command, { stderrLimit: 5 })
      assert.strictEqual(limited.stderr, " end\n")
      assert.strictEqual(limited.stdout, result.stdout)
    })
  )
})

layer(NodeServices.layer)("ProcessUtil.checked", (it) => {
  it.effect("returns stdout unchanged on success", () =>
    Effect.gen(function* () {
      const stdout = yield* ChildProcess.make(process.execPath, ["-e", "process.stdout.write(' raw\\0data\\n')"]).pipe(
        ProcessUtil.run,
        ProcessUtil.checked
      )
      assert.strictEqual(stdout, " raw\0data\n")
    })
  )

  it.effect("reports the command, exit code and the stderr tail on failure", () =>
    Effect.gen(function* () {
      const args = ["-e", "process.stderr.write('omitted' + ' '.repeat(4096) + ' failed\\n'); process.exitCode = 7"]
      const error = yield* ChildProcess.make(process.execPath, args).pipe(
        ProcessUtil.run,
        ProcessUtil.checked,
        Effect.flip
      )
      assert.strictEqual(error._tag, "ProcessError")
      if (error._tag === "ProcessError") {
        assert.strictEqual(error.executable, process.execPath)
        assert.deepStrictEqual(error.args, args)
        assert.strictEqual(error.exitCode, 7)
        assert.strictEqual(error.stderr, `${String.repeat(" ", 4096 - 8)} failed\n`)
        assert.include(error.message, "exited with code 7: failed")
      }
    })
  )

  it.effect("passes redacted arguments to the child and omits their values from command metadata", () =>
    Effect.gen(function* () {
      const command = ChildProcess.make(process.execPath, [
        "-e",
        "process.stderr.write('prefix tail'); process.exitCode = process.argv[1].length",
        Redacted.make("private")
      ])
      const result = yield* command.pipe(ProcessUtil.run({ stderrLimit: 4 }))
      assert.strictEqual(result.exitCode, 7)
      assert.strictEqual(result.args[2], "<redacted>")
      assert.strictEqual(result.stderr, "tail")
      const error = yield* command.pipe(ProcessUtil.run({ stderrLimit: 4 }), ProcessUtil.checked, Effect.flip)
      assert.strictEqual(error._tag, "ProcessError")
      if (error._tag === "ProcessError") {
        assert.strictEqual(error.args[2], "<redacted>")
        assert.strictEqual(error.stderr, "tail")
        assert.notInclude(error.message, "private")
      }
    })
  )

  it.effect("preserves platform errors when spawning fails", () =>
    Effect.gen(function* () {
      const error = yield* ChildProcess.make("./nonexistent-process-util-test", []).pipe(
        ProcessUtil.run,
        ProcessUtil.checked,
        Effect.flip
      )
      assert.strictEqual(error._tag, "PlatformError")
    })
  )
})
