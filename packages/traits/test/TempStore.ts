import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"

import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TestUserDirectories from "./TestUserDirectories.ts"

const root = Layer.effect(
  GitRoot,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.makeTempDirectoryScoped().pipe(Effect.map((root) => ({ root, main: undefined })))
  })
)

/** A database of its own in a temporary directory. */
export const layer = Layer.mergeAll(
  LocalDatabase.layerFromGitRoot.pipe(Layer.provide([root, TestUserDirectories.layer])),
  TraitsSession.layer
).pipe(
  // Each use gets a database of its own.
  Layer.fresh
)
