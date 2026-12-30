import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Database from "../Database/index.ts"
import * as Settings from "../Settings.ts"
import { T } from "../Tables/index.ts"
import { TraitsConfig } from "../TraitsConfig/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TempRemote from "./TempRemote.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestCli from "./TestCli.ts"
import * as TestDatabase from "./TestDatabase.ts"
import * as OfflineProvider from "./workers/OfflineProvider.ts"

const files = {
  ...TestCli.example,
  "a.ts": "bad\n"
}

const setup = Effect.fnUntraced(function* (extra: Record<string, string> = {}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const runner = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  const snapshot = path.join(runner, "snapshot")
  const { root: repo, run: cli } = yield* TestCli.make({ ...files, ...extra })
  /** Restore the last snapshot into a fresh database, as CI does. */
  const run = Effect.fnUntraced(function* (args: ReadonlyArray<string>, code: 0 | 1 = 0) {
    const before = yield* fs.readDirectory(repo)
    const database = yield* fs.makeTempDirectoryScoped({ directory: runner })
    const restored = path.join(runner, Database.filename)
    if (yield* fs.exists(path.join(snapshot, Database.filename))) {
      yield* fs.rename(path.join(snapshot, Database.filename), restored)
    }
    if (yield* fs.exists(restored)) {
      yield* fs.copyFile(restored, path.join(database, Database.filename))
    }
    const output = yield* cli([...args, "--snapshot", snapshot], { code, variables: { TRAITS_DATABASE_DIR: database } })
    const left = yield* fs.readDirectory(repo)
    assert.sameMembers(left, before)
    const saved = yield* fs
      .readDirectory(snapshot)
      .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed([])))
    return {
      requests: Array.filter(String.split(output, "\n"), String.includes(OfflineProvider.marker)).length,
      saved
    }
  })
  return { repo, runner, snapshot, run }
})

const check = ["check"]

layer(NodeServices.layer)("--snapshot", (it) => {
  it.effect(
    "saves only the decisions, and only when the run added or changed any",
    () =>
      Effect.gen(function* () {
        const { repo, runner, snapshot, run } = yield* setup()
        const first = yield* run(check, 1)
        assert.deepEqual(first, { requests: 1, saved: [Database.filename] })
        const counts = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          return yield* Effect.all(
            [db.$count(T.assessments), db.$count(T.segments), db.$count(T.locks), db.$count(T.settings)],
            { concurrency: 1 }
          )
        }).pipe(Effect.provide(TestDatabase.layerFromDirectory(snapshot)))
        assert.deepEqual(counts, [1, 1, 0, 0])

        const unchanged = yield* run(check, 1)
        assert.deepEqual(unchanged, { requests: 0, saved: [] })

        yield* Database.Database.use((db) =>
          db.insert(T.locks).values({ key: "other", holder: "test", pid: process.pid })
        ).pipe(Effect.provide(TestDatabase.layerFromDirectory(runner)))
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "changed\n" })
        const changed = yield* run(check, 1)
        assert.deepEqual(changed, { requests: 1, saved: [Database.filename] })
        const state = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          return yield* Effect.all([db.$count(T.assessments), db.$count(T.locks)], { concurrency: 1 })
        }).pipe(Effect.provide(TestDatabase.layerFromDirectory(snapshot)))
        assert.deepEqual(state, [2, 0])
      }),
    120_000
  )

  it.effect("keeps decisions made before the review agent failed", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const { env, run } = yield* TestCli.make({
        ...files,
        "traits.json": yield* pipe(
          {
            models: { decision: "openai/test" },
            include: ["**/*.ts"],
            agent: { command: process.execPath, args: ["-e", "process.exit(7)"] }
          },
          JsonString.encode(S.toEncoded(TraitsConfig))
        )
      })
      const snapshot = path.join(env.HOME, "snapshot")
      const failed = yield* run(["check", "--review", "--snapshot", snapshot], { code: 2 })
      assert.include(failed, "Agent exited with code 7")
      assert.include(failed, OfflineProvider.marker)
      const retry = yield* run(check, { code: 1, variables: { TRAITS_DATABASE_DIR: snapshot } })
      assert.notInclude(retry, OfflineProvider.marker)
    })
  )

  it.effect(
    "saves a baseline, which later checks reuse",
    () =>
      Effect.gen(function* () {
        const { run } = yield* setup()
        const baseline = yield* run(["baseline"])
        assert.deepEqual(baseline, { requests: 0, saved: [Database.filename] })
        const again = yield* run(["baseline"])
        assert.deepEqual(again, { requests: 0, saved: [] })
        const checked = yield* run(check)
        assert.deepEqual(checked, { requests: 0, saved: [] })
      }),
    120_000
  )

  it.effect("reuses comparisons saved by the first check after a baseline", () =>
    Effect.gen(function* () {
      const { run } = yield* setup({
        "traits/other.md": "---\nname: other\npurpose: Safety\nassertion: Avoid casts.\n---\n"
      })
      yield* run(["baseline"])
      const cold = yield* run(check)
      assert.deepEqual(cold, { requests: 1, saved: [Database.filename] })
      const warm = yield* run(check)
      assert.deepEqual(warm, { requests: 0, saved: [] })
    })
  )

  it.effect(
    "keeps the live database intact through aliases and linked worktrees",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path
        const fs = yield* FileSystem.FileSystem
        const { root, env, run } = yield* TestCli.make(files)
        const database = TestDatabase.layerFromDirectory(root)
        yield* run(["baseline"])
        yield* Settings.update({ disabled: true }).pipe(Effect.provide(database))
        yield* TempRepo.write({ root, file: "a.ts", content: "changed" })
        const alias = path.join(env.HOME, "alias")
        yield* fs.symlink(root, alias)
        for (const target of [".", alias]) {
          const error = yield* run(["baseline", "--snapshot", target], {
            code: 3,
            variables: { TRAITS_DATABASE_DIR: root }
          })
          assert.include(error, "live database directory")
        }
        const before = yield* Settings.read.pipe(Effect.provide(database))
        assert.isTrue(before.disabled)
        yield* TempRemote.git(root, ["add", "."])
        yield* TempRemote.git(root, ["commit", "-qm", "Seed"])
        const cwd = path.join(env.HOME, "worktree")
        yield* TempRemote.git(root, ["worktree", "add", "-q", "--detach", cwd])
        yield* run(["baseline"])
        const cached = yield* run(check, { cwd })
        assert.notInclude(cached, OfflineProvider.marker)
        const error = yield* run(["baseline", "--snapshot", root], { cwd, code: 3 })
        assert.include(error, "live database directory")
        const after = yield* Settings.read.pipe(Effect.provide(database))
        assert.isTrue(after.disabled)
      }),
    120_000
  )

  it.effect("neither saves assessments nor publishes a snapshot for a partial baseline", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { root, env, run } = yield* TestCli.make(files)
      yield* fs.symlink("missing", path.join(root, "z.ts"))
      const target = path.join(env.HOME, "snapshot")
      yield* run(["baseline", "--snapshot", target], { code: 2 })
      const rows = yield* TestDatabase.assessments.pipe(Effect.provide(TestDatabase.layerFromDirectory(root)))
      assert.isEmpty(rows)
      const published = yield* fs.exists(path.join(target, Database.filename))
      assert.isFalse(published)
    })
  )
})
