import { Effect, FileSystem, Path, PlatformError } from "effect"

/** Create exclusively if absent, or atomically replace a regular file while preserving its mode. */
export const write = (directory: string, filename: string) =>
  Effect.fn("AtomicFile.write")(function* (content: string) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const target = path.join(directory, filename)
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
