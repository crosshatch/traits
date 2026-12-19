import { Effect, FileSystem, Path } from "effect"

import * as AtomicFile from "../util/AtomicFile.ts"
import { withLock } from "./withLock.ts"

/**
 * Replace the file with what the function makes of its content, which is undefined when the file is absent. The file is
 * locked from the read to the write, so concurrent updates run one at a time and each sees the one before it.
 */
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
