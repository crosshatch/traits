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
import * as TestClock from "effect/testing/TestClock"

const spawn = (mode: "increment" | "crash" | "take", directory: string) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
    spawner.spawn(
      ChildProcess.make(
        process.execPath,
        [
          "--import",
          import.meta.resolve("reylo/register"),
          fileURLToPath(new URL("workers/ProjectLockWorker.ts", import.meta.url)),
          mode
        ],
        {
          cwd: directory,
          env: { DO_NOT_TRACK: "1" },
          extendEnv: true
        }
      )
    )
  )

layer(NodeServices.layer)("ProjectLock between processes", (it) => {
  it.effect(
    "loses none of the updates that several processes make to one file",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const directory = yield* fs.makeTempDirectoryScoped()
        const workers = yield* Effect.replicateEffect(
          spawn("increment", directory).pipe(
            Effect.flatMap((handle) =>
              Effect.all(
                { exitCode: handle.exitCode, output: handle.all.pipe(Stream.decodeText, Stream.mkString) },
                { concurrency: "unbounded" }
              )
            )
          ),
          8,
          { concurrency: "unbounded" }
        )
        // A worker that fails prints why, which the assertion then shows.
        const failed = Array.filter(workers, ({ exitCode }) => exitCode !== 0)
        assert.deepEqual(failed, [])
        const count = yield* fs.readFileString(path.join(directory, "count"))
        assert.strictEqual(count, "200")
      }).pipe(TestClock.withLive),
    60_000
  )

  it.effect(
    "takes the lock of a holder that exits abruptly while holding it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* fs.makeTempDirectoryScoped()
        const holder = yield* spawn("crash", directory)
        const ready = yield* holder.stdout.pipe(Stream.decodeText, Stream.splitLines, Stream.take(1), Stream.mkString)
        assert.strictEqual(ready, "holding")
        yield* Stream.make("exit").pipe(Stream.encodeText, Stream.run(holder.stdin))
        const exitCode = yield* holder.exitCode
        assert.strictEqual(exitCode, 17)
        const taker = yield* spawn("take", directory)
        const output = yield* taker.stdout.pipe(Stream.decodeText, Stream.mkString)
        assert.strictEqual(output, "took\n")
      }).pipe(TestClock.withLive),
    60_000
  )
})
