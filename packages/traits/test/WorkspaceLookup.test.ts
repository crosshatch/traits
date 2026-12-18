import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer, PlatformError } from "effect"

import * as EnvFile from "../Cli/EnvFile.ts"
import * as GitRoot from "../Git/GitRoot.ts"

layer(NodeServices.layer)("workspace lookup", (it) => {
  it.effect("propagates filesystem errors instead of searching another root or dotenv path", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const denied = PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method: "access" })
      const inaccessible = { ...fs, exists: () => Effect.fail(denied) }
      const root = yield* Layer.build(GitRoot.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(root, denied)
      const realPath = yield* Layer.build(GitRoot.layer).pipe(
        Effect.provideService(FileSystem.FileSystem, { ...fs, realPath: () => Effect.fail(denied) }),
        Effect.flip
      )
      assert.strictEqual(realPath, denied)
      const dotenv = yield* Layer.build(EnvFile.layer({})).pipe(
        Effect.provideService(GitRoot.GitRoot, { root: "/repo", main: undefined }),
        Effect.provideService(FileSystem.FileSystem, inaccessible),
        Effect.flip
      )
      assert.strictEqual(dotenv, denied)
    })
  )
})
