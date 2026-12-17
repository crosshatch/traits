import { Effect, FileSystem, Function, Path, PlatformError } from "effect"

import { Mutex } from "./Mutex.ts"

/** Create exclusively if absent, or atomically replace a regular file while preserving its mode. */
export const write: {
  (
    path: string
  ): (content: string) => Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path>
  (content: string, path: string): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path>
} = Function.dual(
  2,
  Effect.fn("AtomicFile.write")(function* (content: string, target: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const stat = yield* fs.lstat(target).pipe(
      Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined),
      Effect.filterOrFail(
        (stat) => stat === undefined || stat.type === "File",
        () =>
          PlatformError.systemError({
            _tag: "BadResource",
            module: "AtomicFile",
            method: "write",
            pathOrDescriptor: target,
            description: "Expected a regular file."
          })
      )
    )

    const staging = yield* fs.makeTempDirectoryScoped({ directory: path.dirname(target) })
    const staged = path.join(staging, "content")
    yield* fs.writeFileString(staged, content)
    if (stat === undefined) {
      return yield* fs.link(staged, target)
    }
    yield* fs.chmod(staged, stat.mode)
    yield* fs.rename(staged, target)
  }, Effect.scoped)
)

/**
 * Replace the file with what the function makes of its content, which is undefined when the file is absent. The file is
 * locked from the read to the write, so concurrent updates run one at a time and each sees the one before it.
 */
export const update = (directory: string, filename: string) =>
  Effect.fn("AtomicFile.update")(function* <E, R>(f: (content: string | undefined) => Effect.Effect<string, E, R>) {
    const mutex = yield* Mutex
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const target = path.join(directory, filename)
    const parent = yield* fs.realPath(path.dirname(target))
    return yield* Effect.gen(function* () {
      const current = yield* fs
        .readFileString(target)
        .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
      const next = yield* f(current)
      yield* write(next, target)
      return next
    }).pipe(mutex.withLock(path.join(parent, path.basename(target))))
  })
