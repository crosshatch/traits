import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"

import * as AtomicFile from "../util/AtomicFile.ts"
import { withLock } from "./withLock.ts"

/** Replace the file with what the function makes of its content, undefined when absent, locking it from read to write. */
export const updateFile = (directory: string, filename: string) =>
  Effect.fn("ProjectLock.updateFile")(function* <E, R>(
    f: (content: string | undefined) => Effect.Effect<string, E, R>
  ) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const target = path.join(directory, filename)
    const parent = yield* fs.realPath(path.dirname(target))
    return yield* Effect.gen(function* () {
      const current = yield* fs
        .readFileString(target)
        .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
      const next = yield* f(current)
      yield* AtomicFile.write(next, target)
      return next
    }).pipe(withLock(path.join(parent, path.basename(target))))
  })
