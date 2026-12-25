import { Deferred, Effect, FileSystem, Stream } from "effect"

/** Signal once the watcher is ready, then on each file change. */
export const watchFileChanges = Effect.fnUntraced(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  const ready = yield* Deferred.make<void>()
  return fs
    .watch(path, { onReady: () => Deferred.doneUnsafe(ready, Effect.void) })
    .pipe(
      Stream.withSpan("watchFileChanges"),
      Stream.as<void>(undefined),
      Stream.merge(ready.pipe(Deferred.await, Stream.fromEffect), { haltStrategy: "left" })
    )
}, Stream.unwrap)
