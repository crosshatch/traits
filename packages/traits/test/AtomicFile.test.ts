import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Path } from "effect"

import * as AtomicFile from "../util/AtomicFile.ts"

layer(NodeServices.layer)("AtomicFile.write", (it) => {
  it.effect("creates and replaces a file without mutating the original inode", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const target = path.join(directory, "target")
      const original = path.join(directory, "original")
      const write = AtomicFile.write(directory, "target")
      yield* write("before")
      yield* fs.chmod(target, 0o600)
      yield* fs.link(target, original)
      yield* write("after")
      const content = yield* fs.readFileString(target)
      assert.strictEqual(content, "after")
      const previous = yield* fs.readFileString(original)
      assert.strictEqual(previous, "before")
      assert.strictEqual((yield* fs.stat(target)).mode, (yield* fs.stat(original)).mode)
      const entries = yield* fs.readDirectory(directory)
      assert.lengthOf(entries, 2)
    })
  )

  it.effect("supports nested paths and rejects directory targets", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* fs.makeDirectory(path.join(directory, "folder"))
      yield* AtomicFile.write(directory, "folder/target")("after")
      const content = yield* fs.readFileString(path.join(directory, "folder", "target"))
      assert.strictEqual(content, "after")
      const folder = yield* Effect.flip(AtomicFile.write(directory, "folder")("after"))
      assert.strictEqual(folder.reason._tag, "BadResource")
    })
  )
})
