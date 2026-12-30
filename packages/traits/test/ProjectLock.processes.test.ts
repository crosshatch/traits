import { fileURLToPath } from "node:url"

import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as Stream from "effect/Stream"
import * as String from "effect/String"
import * as TestClock from "effect/testing/TestClock"

import * as ProcessUtil from "../util/ProcessUtil.ts"

const worker = (mode: "increment" | "hang" | "take", directory: string) =>
  ChildProcess.make(process.execPath, [fileURLToPath(new URL("workers/ProjectLockWorker.ts", import.meta.url)), mode], {
    cwd: directory,
    env: { DO_NOT_TRACK: "1" },
    extendEnv: true
  })

const spawn = (mode: "hang" | "take", directory: string) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) => spawner.spawn(worker(mode, directory)))

layer(NodeServices.layer)("ProjectLock between processes", (it) => {
  it.effect(
    "loses none of the updates that several processes make to one file",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const directory = yield* fs.makeTempDirectoryScoped()
        const exits = yield* Effect.replicateEffect(
          worker("increment", directory).pipe(
            ProcessUtil.run,
            Effect.map((result) => result.exit)
          ),
          8,
          { concurrency: "unbounded" }
        )
        assert.deepEqual(
          Array.flatMap(exits, (exit) => (exit.exitCode === 0 ? [] : [`${exit.exitCode}: ${exit.stderr}`])),
          []
        )
        const count = yield* fs.readFileString(path.join(directory, "count"))
        assert.strictEqual(count, "200")
      }).pipe(TestClock.withLive),
    60_000
  )

  it.effect(
    "takes the lock of a holder that was killed while holding it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const holder = yield* spawn("hang", directory)
        yield* holder.stdout.pipe(Stream.decodeText, Stream.takeUntil(String.includes("holding")), Stream.runDrain)
        yield* holder.kill({ killSignal: "SIGKILL" })
        const taker = yield* spawn("take", directory)
        const output = yield* taker.stdout.pipe(Stream.decodeText, Stream.mkString)
        assert.strictEqual(output, "took\n")
      }).pipe(TestClock.withLive),
    60_000
  )
})
