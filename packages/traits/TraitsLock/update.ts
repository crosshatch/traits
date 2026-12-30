import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as S from "effect/Schema"

import * as ProjectLock from "../ProjectLock/index.ts"
import type { Digest, WorkspacePath } from "../schema/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TraitsLock from "./TraitsLock.ts"

/**
 * Runs an effect with the rulings given in place of the ones the lock file was loaded with. An operation that saves
 * rulings and carries on wraps what follows in this, since the rulings it was given are as the file stood when it
 * began.
 */
export const withRulings = (rulings: TraitsLock.TraitsLock) =>
  Effect.provideService(TraitsLock.CurrentTraitsLock, rulings)

/** Runs an effect as if the trait file were enabled on the definition with the digest, without recording that it is. */
export const withEnabled = (ruling: { readonly path: WorkspacePath; readonly digest: Digest.Digest }) =>
  Effect.updateService(TraitsLock.CurrentTraitsLock, (rulings) => ({
    ...rulings,
    enabled: { ...rulings.enabled, [ruling.path]: ruling.digest }
  }))

/**
 * Replaces the rulings on traits from outside the project in the lock file, creating it when there is none, and gives
 * them as they stood before and as they stand after. The file is locked from read to write, so updates made at once
 * are all kept, and it is written with two-space indentation, its rulings grouped by directory and sorted. When the
 * configuration names a formatter, its output is written instead, once it is confirmed to still be a JSON object. The
 * rulings of the operation under way are not changed: see withRulings.
 */
export const update = Effect.fn("TraitsLock.update")(function* (
  f: (current: TraitsLock.TraitsLock) => TraitsLock.TraitsLock
) {
  const fs = yield* FileSystem.FileSystem
  const target = yield* TraitsLock.path
  const { format } = yield* TraitsConfig.CurrentTraitsConfig
  return yield* Effect.gen(function* () {
    const text = yield* fs
      .readFileString(target)
      .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("{}")))
    const previous = yield* pipe(text, JsonString.decode(TraitsLock.TraitsLock))
    const current = f(previous)
    const updated = yield* pipe(current, S.encodeEffect(S.fromJsonString(TraitsLock.TraitsLock, { space: 2 })))
    const formatted =
      format === undefined
        ? `${updated}\n`
        : yield* TraitsConfig.format({ config: format, path: TraitsLock.filename, text: `${updated}\n` }).pipe(
            Effect.tap(JsonString.decode(S.JsonObject))
          )
    yield* AtomicFile.write(formatted, target)
    return { previous, current }
  }).pipe(ProjectLock.withLock(target))
})
