import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Config, ConfigProvider, Effect, FileSystem, Layer, Path, PlatformError } from "effect"

import * as EnvFile from "../Cli/EnvFile.ts"
import * as GitRoot from "../Git/GitRoot.ts"

layer(NodeServices.layer)("workspace lookup", (it) => {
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
          Effect.provideService(GitRoot.GitRoot, { root, main }),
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
          Effect.provideService(GitRoot.GitRoot, { root, main: root }),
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
      const root = yield* Layer.build(GitRoot.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(root, denied)
      const realPath = yield* Layer.build(GitRoot.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, { ...fs, realPath: () => denied }),
        Effect.flip
      )
      assert.strictEqual(realPath, denied)
      const dotenv = yield* Layer.build(EnvFile.layer()).pipe(
        Effect.provideService(GitRoot.GitRoot, { root: "/repo", main: undefined }),
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(dotenv, denied)
    })
  )
})
