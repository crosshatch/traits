import { Context, Effect, FileSystem, Layer, Path, type PlatformError, type Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import { Mutex, type MutexError } from "../util/Mutex.ts"
import { empty, TraitsLock } from "./TraitsLock.ts"

/** Where the lock is kept between runs. */
export class TraitsLockStore extends Context.Service<
  TraitsLockStore,
  {
    /** The saved lock, or an empty one when nothing has been saved yet. */
    readonly read: Effect.Effect<TraitsLock, PlatformError.PlatformError | S.SchemaError>
    /** Replaces the saved lock with what the function makes of it. Concurrent updates run one at a time, each seeing the one before it. */
    readonly update: (
      f: (lock: TraitsLock) => TraitsLock
    ) => Effect.Effect<void, PlatformError.PlatformError | S.SchemaError | MutexError>
  }
>()("traits/TraitsLock/TraitsLockStore") {}

/** The name of the lock file at the workspace root. */
export const filename = "traits.lock"

/** Keeps the lock in traits.lock at the workspace root. */
export const layerFromFs = Layer.effect(
  TraitsLockStore,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const decode = (content: string | undefined) =>
      content === undefined ? Effect.succeed(empty) : JsonString.decode(TraitsLock)(content)
    const read = fs.readFileString(path.join(root, filename)).pipe(
      Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined),
      Effect.flatMap(decode),
      Effect.withSpan("TraitsLockStore.read")
    )
    const context = yield* Effect.context<FileSystem.FileSystem | Path.Path | Mutex>().pipe(
      Effect.map(Context.pick(FileSystem.FileSystem, Path.Path, Mutex))
    )
    const update = Effect.fn("TraitsLockStore.update")(function* (f: (lock: TraitsLock) => TraitsLock) {
      yield* AtomicFile.update(
        root,
        filename
      )((content) => decode(content).pipe(Effect.map(f), Effect.flatMap(JsonString.encode(TraitsLock))))
    }, Effect.provide(context))
    return { read, update }
  })
)
