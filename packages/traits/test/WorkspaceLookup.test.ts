import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Config from "effect/Config"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"

import * as Git from "../Git/index.ts"
import { EnvFile } from "../Local/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TempRepo from "./TempRepo.ts"

const discover = Effect.fn("WorkspaceLookup.discover")(function* (cwd: string) {
  const path = yield* Path.Path
  return yield* Git.GitRoot.pipe(
    Effect.provide(Git.layer),
    Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(cwd, ...parts) })
  )
})

layer(NodeServices.layer)("workspace lookup", (it) => {
  it.effect("distinguishes a main checkout, a linked worktree and a worktree of a bare repository", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const main = yield* TempRepo.make({})
      const git = (...args: Array<string>) =>
        ChildProcess.make("git", ["-C", main, ...args]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const initial = yield* discover(main)
      assert.deepEqual(initial, { root: main, main })
      yield* git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.org",
        "commit",
        "--allow-empty",
        "-qm",
        "Initial"
      )
      const linked = path.join(main, "linked")
      yield* git("worktree", "add", "--detach", linked)
      const checkout = yield* discover(linked)
      assert.deepEqual(checkout, { root: linked, main })
      const bare = path.join(main, "bare.git")
      const standalone = path.join(main, "standalone")
      yield* git("clone", "--bare", main, bare)
      yield* git("-C", bare, "worktree", "add", "--detach", standalone)
      const withoutMain = yield* discover(standalone)
      assert.deepEqual(withoutMain, { root: standalone, main: undefined })
    })
  )

  it.effect("propagates Git and spawn errors and rejects malformed worktree listings", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({})
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const simulate = (script: string) =>
        ChildProcessSpawner.make(() => spawner.spawn(ChildProcess.make(process.execPath, ["-e", script])))
      const failed = yield* discover(root).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, simulate("process.exitCode = 7")),
        Effect.flip
      )
      assert.instanceOf(failed, ProcessUtil.ProcessError)
      assert.strictEqual(failed.exit.exitCode, 7)
      const denied = PlatformError.systemError({ _tag: "PermissionDenied", module: "ChildProcess", method: "spawn" })
      const spawnError = yield* discover(root).pipe(
        Effect.provideService(
          ChildProcessSpawner.ChildProcessSpawner,
          ChildProcessSpawner.make(() => denied)
        ),
        Effect.flip
      )
      assert.strictEqual(spawnError, denied)
      const malformed = yield* discover(root).pipe(
        Effect.provideService(
          ChildProcessSpawner.ChildProcessSpawner,
          simulate("process.stdout.write('worktree /tmp')")
        ),
        Effect.flip
      )
      assert.instanceOf(malformed, Git.InvalidWorktreeListError)
    })
  )

  it.effect("uses the first dotenv file from the current directory, worktree or main checkout as a fallback", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const main = yield* fs.makeTempDirectoryScoped()
      const root = path.join(main, "worktree")
      const cwd = path.join(root, "subdir")
      yield* fs.makeDirectory(cwd, { recursive: true })
      for (const directory of [main, root, cwd]) {
        yield* fs.writeFileString(path.join(directory, ".env"), `SOURCE=${path.basename(directory)}\nEXISTING=file`)
        const values = yield* Config.all([Config.String("SOURCE"), Config.String("EXISTING")]).pipe(
          Effect.provide(EnvFile.layer()),
          Effect.provideService(Git.GitRoot, { root, main }),
          Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(cwd, ...parts) }),
          Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env: { EXISTING: "env" } }))
        )
        assert.deepStrictEqual(values, [path.basename(directory), "env"])
      }
    })
  )

  it.effect("only tolerates a missing dotenv file when the flag is omitted", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const build = (dotenv?: string) =>
        Layer.build(EnvFile.layer(dotenv)).pipe(
          Effect.provideService(Git.GitRoot, { root, main: root }),
          Effect.provideService(Path.Path, { ...path, resolve: (...parts) => path.resolve(root, ...parts) })
        )
      yield* build()
      const file = path.join(root, ".env")
      for (const dotenv of [".env", file]) {
        const error = yield* Effect.flip(build(dotenv))
        assert.instanceOf(error, EnvFile.EnvFileNotFoundError)
        assert.deepStrictEqual(error.searched, [file])
      }
    })
  )

  it.effect("propagates filesystem errors instead of searching another root or dotenv path", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const denied = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "access" })
      const inaccessible = { ...fs, exists: () => denied }
      const root = yield* Layer.build(Git.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(root, denied)
      const realPath = yield* Layer.build(Git.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, { ...fs, realPath: () => denied }),
        Effect.flip
      )
      assert.strictEqual(realPath, denied)
      const dotenv = yield* Layer.build(EnvFile.layer()).pipe(
        Effect.provideService(Git.GitRoot, { root: "/repo", main: undefined }),
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(dotenv, denied)
    })
  )
})
