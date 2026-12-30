import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Redacted from "effect/Redacted"
import * as String from "effect/String"

import * as ProcessUtil from "../util/ProcessUtil.ts"

layer(NodeServices.layer)("ProcessUtil.run", (it) => {
  it.effect("keeps full stdout, the stderr tail and the exit code while draining both pipes", () =>
    Effect.gen(function* () {
      const result = yield* ProcessUtil.run(
        ChildProcess.make(process.execPath, [
          "-e",
          "process.stderr.write('x'.repeat(256 * 1024) + ' end\\n'); process.stdout.write(' raw\\0data\\n'); process.exitCode = 7"
        ])
      )
      assert.strictEqual(result.exit.exitCode, 7)
      assert.strictEqual(result.stdout, " raw\0data\n")
      assert.strictEqual(result.exit.stderr, `${String.repeat("x", 4096 - 5)} end\n`)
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
        assert.strictEqual(error.exit.executable, process.execPath)
        assert.deepStrictEqual(error.exit.args, args)
        assert.strictEqual(error.exit.exitCode, 7)
        assert.strictEqual(error.exit.stderr, `${String.repeat(" ", 4096 - 8)} failed\n`)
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
      const result = yield* command.pipe(ProcessUtil.run)
      assert.strictEqual(result.exit.exitCode, 7)
      assert.strictEqual(result.exit.args[2], "<redacted>")
      assert.strictEqual(result.exit.stderr, "prefix tail")
      const error = yield* command.pipe(ProcessUtil.run, ProcessUtil.checked, Effect.flip)
      assert.strictEqual(error._tag, "ProcessError")
      if (error._tag === "ProcessError") {
        assert.strictEqual(error.exit.args[2], "<redacted>")
        assert.strictEqual(error.exit.stderr, "prefix tail")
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
