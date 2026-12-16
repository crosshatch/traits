import { Context, Effect, FileSystem, Layer, Path, type PlatformError, type Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import { empty, TraitsLock } from "./TraitsLock.ts"

/** Where the lock is kept between runs. */
export class TraitsLockStore extends Context.Service<
  TraitsLockStore,
  {
    /** The saved lock, or an empty one when nothing has been saved yet. */
    readonly read: Effect.Effect<TraitsLock, PlatformError.PlatformError | S.SchemaError>
    readonly write: (lock: TraitsLock) => Effect.Effect<void, PlatformError.PlatformError | S.SchemaError>
  }
>()("traits/TraitsLock/TraitsLockStore") {}

const filename = "traits.lock"

/** Keeps the lock in traits.lock at the workspace root. */
export const layer = Layer.effect(
  TraitsLockStore,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const read = fs.readFileString(path.join(root, filename)).pipe(
      Effect.flatMap(JsonString.decode(TraitsLock)),
      Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(empty)),
      Effect.withSpan("TraitsLockStore.read")
    )
    const write = Effect.fn("TraitsLockStore.write")(function* (lock: TraitsLock) {
      const content = yield* JsonString.encode(TraitsLock)(lock)
      yield* AtomicFile.write(
        root,
        filename
      )(content).pipe(Effect.provideService(FileSystem.FileSystem, fs), Effect.provideService(Path.Path, path))
    })
    return { read, write }
  })
)
