import { Context, Effect, FileSystem, Layer, Path, pipe, type PlatformError, type Schema as S } from "effect"

import { GitRoot } from "../Git/GitRoot.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import { Mutex, type MutexError } from "../util/Mutex.ts"
import { TraitsState } from "./TraitsState.ts"

/** Where the state is kept between runs. */
export class TraitsStateStore extends Context.Service<
  TraitsStateStore,
  {
    /** The saved state, or undefined when nothing has been saved yet. */
    readonly read: Effect.Effect<TraitsState | undefined, PlatformError.PlatformError | S.SchemaError>
    /** Replaces the saved state with what the function makes of it. Concurrent updates run one at a time, each seeing the one before it. */
    readonly update: (
      f: (state: TraitsState | undefined) => TraitsState
    ) => Effect.Effect<void, PlatformError.PlatformError | S.SchemaError | MutexError>
  }
>()("traits/TraitsState/TraitsStateStore") {}

/** The name of the state file at the workspace root. */
export const filename = "traits.state"

/** Keeps the state in traits.state at the workspace root. */
export const layerFromFs = Layer.effect(
  TraitsStateStore,
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const decode = (content: string | undefined) =>
      content === undefined ? Effect.undefined : pipe(content, JsonString.decode(TraitsState))
    const read = fs.readFileString(path.join(root, filename)).pipe(
      Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined),
      Effect.flatMap(decode),
      Effect.withSpan("TraitsStateStore.read")
    )
    const context = yield* Effect.context<FileSystem.FileSystem | Path.Path | Mutex>().pipe(
      Effect.map(Context.pick(FileSystem.FileSystem, Path.Path, Mutex))
    )
    const update = Effect.fn("TraitsStateStore.update")(function* (f: (state: TraitsState | undefined) => TraitsState) {
      yield* pipe(
        (content: string | undefined) =>
          decode(content).pipe(Effect.map(f), Effect.flatMap(JsonString.encode(TraitsState))),
        AtomicFile.update(root, filename)
      )
    }, Effect.provide(context))
    return { read, update }
  })
)
