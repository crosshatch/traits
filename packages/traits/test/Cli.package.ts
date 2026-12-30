import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TestCli from "./TestCli.ts"
import * as OfflineProvider from "./workers/OfflineProvider.ts"

layer(NodeServices.layer)("published package", (it) => {
  it.effect(
    "installs with strict peers and checks a file through the installed traits command",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path
        const source = yield* path.fromFileUrl(new URL("../", import.meta.url))
        const { root: cwd, env } = yield* TestCli.make({
          "package.json": '{"private":true,"dependencies":{"traits":"file:./traits.tgz"}}',
          ...TestCli.example,
          "a.ts": "bad\n"
        })
        // Launch pnpm in the workspace so Corepack uses its pinned version for both commands.
        const pnpm = (directory: string, args: ReadonlyArray<string>) =>
          ChildProcess.make("pnpm", ["--dir", directory, ...args], { cwd: source, extendEnv: true }).pipe(
            ProcessUtil.run,
            ProcessUtil.checked
          )
        yield* pnpm(source, ["pack", "--out", path.join(cwd, "traits.tgz"), "--silent"])
        yield* pnpm(cwd, ["install", "--strict-peer-dependencies"])

        // A missing bin must fail even if the workspace has a traits command on PATH.
        const { exit } = yield* ProcessUtil.run(
          path.sep === "\\"
            ? ChildProcess.make("cmd.exe", ["/d", "/c", "node_modules\\.bin\\traits.cmd", "check"], { cwd, env })
            : ChildProcess.make("./node_modules/.bin/traits", ["check"], { cwd, env })
        )
        assert.strictEqual(exit.exitCode, 1, exit.stderr)
        assert.include(exit.stderr, OfflineProvider.marker)
      }),
    120_000
  )
})
