import { Effect, FileSystem, Layer } from "effect"

import { GitRoot } from "../Git/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as TraitsSession from "../TraitsSession.ts"

const root = Layer.effect(
  GitRoot,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.makeTempDirectoryScoped().pipe(Effect.map((root) => ({ root, main: undefined })))
  })
)

/** A database of its own in a temporary directory. */
export const layer = Layer.mergeAll(LocalDatabase.layerFromGitRoot.pipe(Layer.provide(root)), TraitsSession.layer).pipe(
  // Each use gets a database of its own.
  Layer.fresh
)
