import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer, Path, pipe } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"
import { TestClock } from "effect/testing"

import * as AtomicFile from "../util/AtomicFile.ts"
import * as Mutex from "../util/Mutex.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Mutex", (it) => {
  it.effect("serializes concurrent updates to a file, within a process and between processes", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const increment = pipe(
        (content: string | undefined) =>
          Effect.succeed(String(Number(content ?? "0") + 1)).pipe(Effect.delay("1 millis")),
        AtomicFile.update(directory, "count")
      )
      // Each layer has its own queues, as each process would, so the two contend only through the file lock.
      yield* Effect.forEach(
        [Mutex.layer(directory), Mutex.layer(directory)],
        (process) =>
          increment.pipe(
            Effect.replicateEffect(10, { concurrency: "unbounded", discard: true }),
            Effect.provide(process)
          ),
        { concurrency: "unbounded", discard: true }
      ).pipe(
        // Waiters wait in real time.
        TestClock.withLive
      )
      const count = yield* fs.readFileString(path.join(directory, "count"))
      assert.strictEqual(count, "20")
    })
  )
})
