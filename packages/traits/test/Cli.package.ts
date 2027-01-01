import * as NodeServices from "@effect/platform-node/NodeServices"
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as Reactivity from "effect/reactivity/Reactivity"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TestCli from "./TestCli.ts"
import * as OfflineProvider from "./workers/OfflineProvider.ts"

const source = Effect.gen(function* () {
  const path = yield* Path.Path
  return yield* path.fromFileUrl(new URL("../", import.meta.url))
})

/** Runs pnpm on a directory. It is launched in the workspace so Corepack uses the version pinned there. */
const pnpm = Effect.fnUntraced(function* (directory: string, args: ReadonlyArray<string>) {
  const cwd = yield* source
  return yield* ChildProcess.make("pnpm", ["--dir", directory, ...args], { cwd, extendEnv: true }).pipe(
    ProcessUtil.run,
    ProcessUtil.checked
  )
})

/** Packs the built package into the project as traits.tgz. */
const pack = Effect.fnUntraced(function* (cwd: string) {
  const path = yield* Path.Path
  const directory = yield* source
  yield* pnpm(directory, ["pack", "--out", path.join(cwd, "traits.tgz"), "--silent"])
})

/** Runs the installed traits command. A missing bin must fail even if the workspace has a traits command on PATH. */
const check = ({ root: cwd, env }: { readonly root: string; readonly env: Record<string, string> }) =>
  ProcessUtil.run(
    process.platform === "win32"
      ? ChildProcess.make("cmd.exe", ["/d", "/c", "node_modules\\.bin\\traits.cmd", "check"], { cwd, env })
      : ChildProcess.make("./node_modules/.bin/traits", ["check"], { cwd, env })
  )

/** Every saved decision in the project's database, read without opening it through Traits, which would upgrade it. */
const rows = (directory: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path
    const client = yield* SqliteClient.make({ filename: path.join(directory, "traits.sqlite"), readonly: true })
    return yield* Effect.all(
      {
        models: client.unsafe("SELECT * FROM models ORDER BY id"),
        assessments: client.unsafe("SELECT * FROM assessments ORDER BY id"),
        segments: client.unsafe("SELECT * FROM segments ORDER BY id"),
        comparisons: client.unsafe("SELECT * FROM comparisons ORDER BY id")
      },
      { concurrency: 1 }
    )
  }).pipe(Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make), Effect.scoped)

const local = '{"private":true,"dependencies":{"traits":"file:./traits.tgz"}}'

layer(NodeServices.layer)("published package", (it) => {
  it.effect(
    "installs with strict peers and checks a file through the installed traits command",
    () =>
      Effect.gen(function* () {
        const project = yield* TestCli.make({ "package.json": local, ...TestCli.example, "a.ts": "bad\n" })
        yield* pack(project.root)
        yield* pnpm(project.root, ["install", "--strict-peer-dependencies"])

        const { exit } = yield* check(project)
        assert.strictEqual(exit.exitCode, 1, exit.stderr)
        assert.include(exit.stderr, OfflineProvider.marker)
      }),
    120_000
  )

  it.effect(
    "checks a project that the latest release has already checked",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const project = yield* TestCli.make({
          "package.json": '{"private":true,"dependencies":{"traits":"latest"}}',
          "pnpm-workspace.yaml": "minimumReleaseAge: 0\n",
          ...TestCli.example,
          "a.ts": "bad\n"
        })
        yield* pnpm(project.root, ["install", "--no-frozen-lockfile"])
        const released = yield* check(project)
        assert.strictEqual(released.exit.exitCode, 1, released.exit.stderr)
        assert.include(released.exit.stderr, OfflineProvider.marker)

        const saved = yield* rows(project.root)
        assert.isNotEmpty(saved.assessments)
        assert.isNotEmpty(saved.segments)

        yield* pack(project.root)
        yield* fs.writeFileString(path.join(project.root, "package.json"), local)
        yield* pnpm(project.root, ["install", "--no-frozen-lockfile"])
        const upgraded = yield* check(project)
        assert.strictEqual(upgraded.exit.exitCode, 1, upgraded.exit.stderr)
        assert.include(upgraded.stdout, "traits/example.md", upgraded.exit.stderr)
        assert.notInclude(upgraded.exit.stderr, OfflineProvider.marker)
        const kept = yield* rows(project.root)
        assert.deepEqual(kept, saved)
      }),
    120_000
  )
})
