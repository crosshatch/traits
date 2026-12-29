import { fileURLToPath } from "node:url"

import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { TestClock } from "effect/testing"
import * as Database from "traits/Database/index.ts"
import { T } from "traits/Tables/index.ts"
import * as TempRepo from "traits/test/TempRepo.ts"
import * as TestDatabase from "traits/test/TestDatabase.ts"
import * as OfflineProvider from "traits/test/workers/OfflineProvider.ts"

const config = `{"models":{"decision":"openai/example"},"include":["*.ts"]}`
const rulings = `{"node_modules/dep/traits":{"shared":"y:${String.repeat("0", 64)}"}}`

const setup = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const runner = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  const output = path.join(runner, "output")
  const repo = yield* TempRepo.make({
    "traits.json": config,
    "traits-lock.json": rulings,
    "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
    "a.ts": "bad\n"
  })
  /** Runs the script, and gives how it exited, how many model requests it made and what it reported. */
  const runCheck = Effect.fnUntraced(function* (restored: boolean, env: Record<string, string> = {}) {
    const before = yield* fs.readDirectory(repo)
    yield* fs.writeFileString(output, "")
    const handle = yield* spawner.spawn(
      ChildProcess.make(process.execPath, [fileURLToPath(new URL("../main.ts", import.meta.url))], {
        cwd: repo,
        extendEnv: true,
        env: {
          RUNNER_TEMP: runner,
          GITHUB_OUTPUT: output,
          NODE_OPTIONS: `--import=${import.meta.resolve("traits/test/workers/OfflineProviderPreload.ts")}`,
          CI: "true",
          DO_NOT_TRACK: "1",
          OPENAI_API_KEY: "test",
          ALLOWANCE: "-1",
          REVIEW: "false",
          FROZEN: "false",
          AGENT: "",
          CACHE: "true",
          RESTORED: `${restored}`,
          ...env
        }
      })
    )
    const [exitCode, stdout] = yield* Effect.all(
      [handle.exitCode, handle.stdout.pipe(Stream.decodeText, Stream.mkString), handle.stderr.pipe(Stream.runDrain)],
      { concurrency: "unbounded" }
    )
    const left = yield* fs.readDirectory(repo)
    const databaseFiles = (files: ReadonlyArray<string>) => Array.filter(files, String.startsWith("traits.sqlite"))
    assert.sameMembers(databaseFiles(left), databaseFiles(before))
    const restoredConfig = yield* fs.readFileString(path.join(repo, "traits.json"))
    assert.strictEqual(restoredConfig, config)
    return yield* fs.readFileString(output).pipe(
      Effect.map((reported) => ({
        exitCode,
        requests: Array.filter(String.split(stdout, "\n"), String.includes(OfflineProvider.marker)).length,
        reported
      }))
    )
  }, Effect.scoped)
  return { fs, repo, cache: path.join(runner, "traits", "cache"), runCheck }
})

layer(NodeServices.layer)("the GitHub Action's check script", (it) => {
  it.effect(
    "caches only assessments outside the checkout, and asks again only for what changed",
    () =>
      Effect.gen(function* () {
        const { fs, repo, cache, runCheck } = yield* setup
        const first = yield* runCheck(false)
        assert.deepEqual<unknown>(first, { exitCode: 1, requests: 1, reported: "changed=true\n" })
        const cached = yield* fs.readDirectory(cache)
        assert.sameMembers(cached, ["traits.sqlite"])
        const counts = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          return yield* Effect.all(
            [
              db.$count(T.assessments),
              db.$count(T.segments),
              db.$count(T.locks),
              db.$count(T.allowances),
              db.$count(T.usage)
            ],
            { concurrency: 1 }
          )
        }).pipe(Effect.provide(TestDatabase.layerAt(cache)))
        assert.deepEqual(counts, [1, 1, 0, 0, 0])

        const unchanged = yield* runCheck(true)
        assert.deepEqual<unknown>(unchanged, { exitCode: 1, requests: 0, reported: "" })

        // A lock in the restored checkout must not survive the next cache save.
        yield* Database.Database.use((db) =>
          db.insert(T.locks).values({ key: "other", holder: "test", pid: process.pid })
        ).pipe(Effect.provide(TestDatabase.layerAt(cache)))
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "changed\n" })
        const changed = yield* runCheck(true)
        assert.deepEqual<unknown>(changed, { exitCode: 1, requests: 1, reported: "changed=true\n" })
        const locks = yield* Database.Database.use((db) => db.$count(T.locks)).pipe(
          Effect.provide(TestDatabase.layerAt(cache))
        )
        assert.strictEqual(locks, 0)

        // A checkout database takes precedence, even when a different cache was restored.
        yield* TestDatabase.seed([]).pipe(
          Effect.andThen(
            Database.Database.use((db) =>
              db.insert(T.allowances).values({ id: 1, nanodollars: 7_000_000_000, updated: 0 })
            )
          ),
          Effect.provide(TestDatabase.layerAt(repo))
        )
        const local = yield* runCheck(true)
        assert.deepEqual<unknown>(local, { exitCode: 1, requests: 1, reported: "changed=true\n" })
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "uncached\n" })
        const disabled = yield* runCheck(false, { CACHE: "false" })
        assert.deepEqual<unknown>(disabled, { exitCode: 1, requests: 1, reported: "" })
        const localState = yield* Effect.gen(function* () {
          const db = yield* Database.Database
          const [saved] = yield* db.select().from(T.allowances)
          return yield* db.$count(T.usage).pipe(Effect.map((usage) => [saved?.nanodollars, usage]))
        }).pipe(Effect.provide(TestDatabase.layerAt(repo)))
        assert.deepEqual(localState, [7_000_000_000, 0])
      }).pipe(TestClock.withLive),
    120_000
  )

  it.effect("runs the published CLI when one was installed", () =>
    Effect.gen(function* () {
      const { fs, cache, runCheck } = yield* setup
      const path = yield* Path.Path
      const cli = path.join(path.dirname(cache), "traits.mjs")
      yield* fs.makeDirectory(path.dirname(cli), { recursive: true })
      yield* fs.writeFileString(cli, `process.exitCode = process.argv[2] === "check" ? 7 : 8\n`)
      const result = yield* runCheck(false, { CLI: cli })
      assert.deepEqual<unknown>(result, { exitCode: 7, requests: 0, reported: "" })
    }).pipe(TestClock.withLive)
  )

  it.effect(
    "overrides the agent for the run and rejects an unknown preset or time limit",
    () =>
      Effect.gen(function* () {
        const { runCheck } = yield* setup
        const overridden = yield* runCheck(false, {
          AGENT: "opencode",
          AGENT_ARGS: "--model\n  example/model\n",
          AGENT_TIMEOUT: "1 minute",
          CACHE: "false"
        })
        assert.deepEqual<unknown>(overridden, { exitCode: 1, requests: 1, reported: "" })
        const invalid = yield* runCheck(false, { AGENT: "unknown", CACHE: "false" })
        assert.deepEqual<unknown>(invalid, { exitCode: 3, requests: 0, reported: "" })
        const untimed = yield* runCheck(false, { AGENT: "opencode", AGENT_TIMEOUT: "soon", CACHE: "false" })
        assert.deepEqual<unknown>(untimed, { exitCode: 3, requests: 0, reported: "" })
      }).pipe(TestClock.withLive),
    120_000
  )

  it.effect(
    "fails a frozen run when the package of an enabled acquired trait is not installed",
    () =>
      Effect.gen(function* () {
        const { runCheck } = yield* setup
        const frozen = yield* runCheck(false, { CACHE: "false", FROZEN: "true" })
        assert.deepEqual<unknown>(frozen, { exitCode: 3, requests: 0, reported: "" })
      }).pipe(TestClock.withLive),
    120_000
  )
})
