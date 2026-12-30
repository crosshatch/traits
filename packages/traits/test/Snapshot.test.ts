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

import * as Database from "../Database/index.ts"
import { T } from "../Tables/index.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as OfflineProvider from "./workers/OfflineProvider.ts"

const config = `{"models":{"decision":"openai/example"},"include":["*.ts"]}`

const setup = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const runner = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  const snapshot = path.join(runner, "snapshot")
  const repo = yield* TempRepo.make({
    "traits.json": config,
    "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
    "a.ts": "bad\n"
  })
  /** Runs the CLI as a CI run does, with a database of its own that starts from the last snapshot, and gives how it exited, how many model requests it made and whether it saved a snapshot. */
  const run = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
    const before = yield* fs.readDirectory(repo)
    const database = yield* fs.makeTempDirectoryScoped({ directory: runner })
    const restored = path.join(runner, Database.filename)
    if (yield* fs.exists(path.join(snapshot, Database.filename))) {
      yield* fs.rename(path.join(snapshot, Database.filename), restored)
    }
    if (yield* fs.exists(restored)) {
      yield* fs.copyFile(restored, path.join(database, Database.filename))
    }
    const handle = yield* spawner.spawn(
      ChildProcess.make(
        process.execPath,
        [fileURLToPath(new URL("../Cli/main.ts", import.meta.url)), ...args, "--snapshot", snapshot],
        {
          cwd: repo,
          extendEnv: true,
          env: {
            TRAITS_DATABASE_DIR: database,
            NODE_OPTIONS: `--import=${import.meta.resolve("./workers/OfflineProviderPreload.ts")}`,
            CI: "true",
            DO_NOT_TRACK: "1",
            OPENAI_API_KEY: "test"
          }
        }
      )
    )
    const [exitCode, output] = yield* Effect.all(
      [handle.exitCode, handle.all.pipe(Stream.decodeText, Stream.mkString)],
      { concurrency: "unbounded" }
    )
    const left = yield* fs.readDirectory(repo)
    assert.sameMembers(left, before)
    const saved = yield* fs
      .readDirectory(snapshot)
      .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed([])))
    return {
      exitCode,
      requests: Array.filter(String.split(output, "\n"), String.includes(OfflineProvider.marker)).length,
      saved
    }
  }, Effect.scoped)
  return { fs, path, repo, runner, snapshot, run }
})

const check = ["check"]

layer(NodeServices.layer)("--snapshot", (it) => {
  it.effect(
    "saves only the decisions, and only when the run added or changed any",
    () =>
      Effect.gen(function* () {
        const { repo, runner, snapshot, run } = yield* setup
        const first = yield* run(check)
        assert.deepEqual<unknown>(first, { exitCode: 1, requests: 1, saved: [Database.filename] })
        const counts = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          return yield* Effect.all(
            [db.$count(T.assessments), db.$count(T.segments), db.$count(T.locks), db.$count(T.settings)],
            { concurrency: 1 }
          )
        }).pipe(Effect.provide(TestDatabase.layerFromDirectory(snapshot)))
        assert.deepEqual(counts, [1, 1, 0, 0])

        const unchanged = yield* run(check)
        assert.deepEqual<unknown>(unchanged, { exitCode: 1, requests: 0, saved: [] })

        yield* Database.Database.use((db) =>
          db.insert(T.locks).values({ key: "other", holder: "test", pid: process.pid })
        ).pipe(Effect.provide(TestDatabase.layerFromDirectory(runner)))
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "changed\n" })
        const changed = yield* run(check)
        assert.deepEqual<unknown>(changed, { exitCode: 1, requests: 1, saved: [Database.filename] })
        const state = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          return yield* Effect.all([db.$count(T.assessments), db.$count(T.locks)], { concurrency: 1 })
        }).pipe(Effect.provide(TestDatabase.layerFromDirectory(snapshot)))
        assert.deepEqual(state, [2, 0])
      }).pipe(TestClock.withLive),
    120_000
  )

  it.effect(
    "saves a baseline, which later checks reuse",
    () =>
      Effect.gen(function* () {
        const { run } = yield* setup
        const baseline = yield* run(["baseline"])
        assert.deepEqual<unknown>(baseline, { exitCode: 0, requests: 0, saved: [Database.filename] })
        const again = yield* run(["baseline"])
        assert.deepEqual<unknown>(again, { exitCode: 0, requests: 0, saved: [] })
        const checked = yield* run(check)
        assert.deepEqual<unknown>(checked, { exitCode: 0, requests: 0, saved: [] })
      }).pipe(TestClock.withLive),
    120_000
  )
})
