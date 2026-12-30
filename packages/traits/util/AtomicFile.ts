import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Function from "effect/Function"
import * as Path from "effect/Path"
import * as PlatformError from "effect/PlatformError"

export const prefix = ".traits-"

/** A directory beside the target for the scope, so that what is staged in it can be renamed onto the target. */
export const staging = Effect.fnUntraced(function* (target: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  return yield* fs.makeTempDirectoryScoped({ directory: path.dirname(target), prefix })
})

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

    const directory = yield* staging(target)
    const staged = path.join(directory, "content")
    yield* fs.writeFileString(staged, content)
    if (stat === undefined) {
      return yield* fs.link(staged, target)
    }
    yield* fs.chmod(staged, stat.mode)
    yield* fs.rename(staged, target)
  }, Effect.scoped)
)
