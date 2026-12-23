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
import * as ProcessUtil from "traits/util/ProcessUtil.ts"

const action = fileURLToPath(new URL("../main.ts", import.meta.url))
const provider = import.meta.resolve("traits/test/workers/OfflineProviderPreload.ts")

layer(NodeServices.layer)("the GitHub Action's check script", (it) => {
  it.effect(
    "caches only assessments outside the checkout, and asks again only for what changed",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
        const runner = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
        const output = path.join(runner, "output")
        const cache = path.join(runner, "traits", "cache")
        const config = '{"models":{"decision":"openai/example"},"include":["*.ts"]}'
        const repo = yield* TempRepo.make({
          "traits.json": config,
          "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
          "a.ts": "bad\n"
        })
        /** Runs the script, and gives how it exited, how many model requests it made and what it reported. */
        const runCheck = Effect.fnUntraced(function* (restored: boolean, env: Record<string, string> = {}) {
          const before = yield* fs.readDirectory(repo)
          yield* fs.writeFileString(output, "")
          const handle = yield* spawner.spawn(
            ChildProcess.make(process.execPath, [action], {
              cwd: repo,
              extendEnv: true,
              env: {
                RUNNER_TEMP: runner,
                GITHUB_OUTPUT: output,
                NODE_OPTIONS: `--import=${provider}`,
                CI: "true",
                DO_NOT_TRACK: "1",
                OPENAI_API_KEY: "test",
                ALLOWANCE: "2",
                CONFIRM: "false",
                AGENT_MODEL: "",
                CACHE: "true",
                RESTORED: `${restored}`,
                ...env
              }
            })
          )
          const [exitCode, stderr] = yield* Effect.all(
            [
              handle.exitCode,
              handle.stderr.pipe(Stream.decodeText, Stream.mkString),
              handle.stdout.pipe(Stream.runDrain)
            ],
            { concurrency: "unbounded" }
          )
          const left = yield* fs.readDirectory(repo)
          const databaseFiles = (files: ReadonlyArray<string>) =>
            Array.filter(files, String.startsWith("traits.sqlite"))
          assert.sameMembers(databaseFiles(left), databaseFiles(before))
          const restoredConfig = yield* fs.readFileString(path.join(repo, "traits.json"))
          assert.strictEqual(restoredConfig, config)
          const reported = yield* fs.readFileString(output)
          return {
            exitCode,
            requests: Array.filter(String.split(stderr, "\n"), String.includes(OfflineProvider.marker)).length,
            reported
          }
        }, Effect.scoped)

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

        const hosted = {
          NODE_OPTIONS: `--import=${new URL("HostedPreload.ts", import.meta.url).href}`,
          TRAITS_ACTION_STORE_URL: "https://store.example",
          ACTIONS_ID_TOKEN_REQUEST_URL: "https://oidc.example/token",
          ACTIONS_ID_TOKEN_REQUEST_TOKEN: "test"
        }
        // Even with a cache available the first hosted run starts empty, and the next process reuses it.
        const initial = yield* runCheck(true, hosted)
        assert.deepEqual<unknown>(initial, { exitCode: 1, requests: 1, reported: "" })
        const reused = yield* runCheck(false, hosted)
        assert.deepEqual<unknown>(reused, { exitCode: 1, requests: 0, reported: "" })

        const checkout = yield* TempRepo.make({
          "traits.json":
            '{"models":{"decision":"openai/example"},"include":["*.ts"],"store":{"url":"https://store.example"}}',
          "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n",
          "a.ts": "bad\n"
        })
        yield* ChildProcess.make("git", [
          "-C",
          checkout,
          "remote",
          "add",
          "origin",
          "git@github.com:acme/project.git"
        ]).pipe(ProcessUtil.run, ProcessUtil.checked)
        yield* fs.writeFileString(output, "")
        yield* ChildProcess.make(process.execPath, [fileURLToPath(new URL("../provision.ts", import.meta.url))], {
          cwd: checkout,
          extendEnv: true,
          env: {
            ...hosted,
            STORE: "",
            TRAITS_ACTION_STORE_URL: "",
            GITHUB_OUTPUT: output,
            GITHUB_REPOSITORY_OWNER_ID: "42"
          }
        }).pipe(ProcessUtil.run, ProcessUtil.checked)
        const resolved = yield* fs.readFileString(output)
        assert.strictEqual(resolved, "url=https://store.example\n")
        const cli = (...args: Array<string>) =>
          ChildProcess.make(process.execPath, [fileURLToPath(import.meta.resolve("traits/Cli/main.ts")), ...args], {
            cwd: checkout,
            extendEnv: true,
            env: {
              HOME: runner,
              RUNNER_TEMP: runner,
              NODE_OPTIONS: hosted.NODE_OPTIONS,
              DO_NOT_TRACK: "1",
              CI: "true",
              OPENAI_API_KEY: "test"
            }
          }).pipe(ProcessUtil.run)
        const login = yield* cli("login", "--store", "https://store.example")
        assert.strictEqual(Number(login.exitCode), 0, login.stderr)
        const localReuse = yield* cli("check", "--allowance", "2")
        assert.strictEqual(Number(localReuse.exitCode), 1, localReuse.stderr)
        assert.isFalse(String.includes(localReuse.stderr, OfflineProvider.marker))
        yield* TempRepo.write({ root: checkout, file: "a.ts", content: "changed\n" })
        const localWrite = yield* cli("check", "--allowance", "2")
        assert.strictEqual(Number(localWrite.exitCode), 1, localWrite.stderr)
        assert.include(localWrite.stderr, OfflineProvider.marker)
        const preview = yield* cli("prune", "--dry-run")
        assert.strictEqual(Number(preview.exitCode), 0, preview.stderr)
        const guarded = yield* cli("prune")
        assert.include(guarded.stderr, "--shared")

        // A lock in the restored checkout must not survive the next cache save.
        yield* Database.Database.use((db) =>
          db.insert(T.locks).values({ key: "other", holder: "test", pid: process.pid })
        ).pipe(Effect.provide(TestDatabase.layerAt(cache)))
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "changed\n" })
        const ciReuse = yield* runCheck(false, hosted)
        assert.deepEqual<unknown>(ciReuse, { exitCode: 1, requests: 0, reported: "" })
        const changed = yield* runCheck(true)
        assert.deepEqual<unknown>(changed, { exitCode: 1, requests: 1, reported: "changed=true\n" })
        const locks = yield* Database.Database.use((db) => db.$count(T.locks)).pipe(
          Effect.provide(TestDatabase.layerAt(cache))
        )
        assert.strictEqual(locks, 0)

        // A checkout database takes precedence, even when a different cache was restored.
        yield* TestDatabase.seed([]).pipe(Effect.provide(TestDatabase.layerAt(repo)))
        yield* Database.Database.use((db) =>
          db.insert(T.allowances).values({ id: 1, nanodollars: 7_000_000_000, updated: 0 })
        ).pipe(Effect.provide(TestDatabase.layerAt(repo)))
        const local = yield* runCheck(true, { AGENT_MODEL: "example/model", OPENROUTER_API_KEY: "test" })
        assert.deepEqual<unknown>(local, { exitCode: 1, requests: 1, reported: "changed=true\n" })
        yield* TempRepo.write({ root: repo, file: "a.ts", content: "uncached\n" })
        const disabled = yield* runCheck(false, { CACHE: "false" })
        assert.deepEqual<unknown>(disabled, { exitCode: 1, requests: 1, reported: "" })
        const localState = yield* Database.Database.use((db) =>
          Effect.gen(function* () {
            const [saved] = yield* db.select().from(T.allowances)
            const usage = yield* db.$count(T.usage)
            return [saved?.nanodollars, usage]
          })
        ).pipe(Effect.provide(TestDatabase.layerAt(repo)))
        assert.deepEqual(localState, [7_000_000_000, 0])
      }).pipe(TestClock.withLive),
    120_000
  )
})
