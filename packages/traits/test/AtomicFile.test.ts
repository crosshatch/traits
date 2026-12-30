import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import * as AtomicFile from "../util/AtomicFile.ts"

layer(NodeServices.layer)("AtomicFile.write", (it) => {
  it.effect("creates and replaces a file without mutating the original inode", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const target = path.join(directory, "target")
      const original = path.join(directory, "original")
      const write = AtomicFile.write(target)
      yield* write("before")
      yield* fs.chmod(target, 0o600)
      yield* fs.link(target, original)
      yield* write("after")
      const content = yield* fs.readFileString(target)
      assert.strictEqual(content, "after")
      const previous = yield* fs.readFileString(original)
      assert.strictEqual(previous, "before")
      const targetInfo = yield* fs.stat(target)
      const originalInfo = yield* fs.stat(original)
      assert.strictEqual(targetInfo.mode, originalInfo.mode)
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
      const nested = path.join(directory, "folder", "target")
      yield* AtomicFile.write("after", nested)
      const content = yield* fs.readFileString(nested)
      assert.strictEqual(content, "after")
      const folder = yield* Effect.flip(AtomicFile.write("after", path.join(directory, "folder")))
      assert.strictEqual(folder.reason._tag, "BadResource")
    })
  )
})
