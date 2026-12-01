import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { ConfigProvider, Effect, FileSystem, Path } from "effect"

import * as LocalPaths from "../local/LocalPaths.ts"
import { git } from "./_localWorkspace.ts"

/** The paths found from this directory, with these environment variables. */
const find = (start: string, env: Record<string, string>) =>
  LocalPaths.find(start).pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))))

layer(NodeServices.layer)((it) => {
  it.effect("finds traits/ at the root of the repository containing the directory, from any subdirectory", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.realPath(temporary)
      yield* git(root, "init", "--quiet")
      yield* fs.makeDirectory(path.join(root, "traits"))
      yield* fs.makeDirectory(path.join(root, "src", "nested"), { recursive: true })

      const paths = yield* find(path.join(root, "src", "nested"), {})

      expect(paths.root).toBe(root)
      expect(paths.directory).toBe(path.join(root, "traits"))
      expect(paths.cache).toBe(path.join(root, "traits", ".cache"))
    })
  )

  it.effect(
    "uses the traits directory TRAITS_DIRECTORY names, outside the repository, with its configuration and cache",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const temporary = yield* fs.makeTempDirectoryScoped()
        const root = yield* fs.realPath(temporary)
        const outside = yield* fs.makeTempDirectoryScoped()
        const elsewhere = yield* fs.realPath(outside)
        yield* git(root, "init", "--quiet")

        const paths = yield* find(root, { TRAITS_DIRECTORY: elsewhere })

        expect(paths.root).toBe(root)
        expect(paths.directory).toBe(elsewhere)
        expect(paths.config).toBe(path.join(elsewhere, "config.json"))
        expect(paths.cache).toBe(path.join(elsewhere, ".cache"))
      })
  )

  it.effect("reports a TRAITS_DIRECTORY that does not exist rather than falling back to traits/", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.realPath(temporary)
      yield* git(root, "init", "--quiet")
      yield* fs.makeDirectory(path.join(root, "traits"))
      const missing = path.join(root, "..", "no-such-traits-directory")

      const error = yield* Effect.flip(find(root, { TRAITS_DIRECTORY: missing }))

      expect(error._tag).toBe("WorkspaceDirectoryError")
    })
  )
})
