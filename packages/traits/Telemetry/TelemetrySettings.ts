import { Effect, FileSystem, Function, Path, pipe, Schema as S } from "effect"
import { SecureRandom } from "effect/crypto"

import * as TraitsEnv from "../TraitsEnv.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Mutex from "../util/Mutex.ts"

/**
 * What a machine remembers about telemetry between runs. Fields this version does not know are kept as they are, so
 * that versions of Traits sharing a machine can read and rewrite each other's settings.
 */
export type TelemetrySettings = typeof TelemetrySettings.Type
export const TelemetrySettings = S.StructWithRest(
  S.Struct({
    id: S.String.check(S.isUUID(4)).annotateKey({
      description: "Identifies this installation in what it reports. Generated at random and derived from nothing."
    }),
    enabled: S.Boolean.annotateKey({ description: "Whether uses of Traits are reported from this machine." })
  }),
  [S.Record(S.String, S.Json)]
)

/**
 * Saves what the function makes of the saved settings, or of new ones when none are saved. The settings are locked from
 * the read to the write, so no two processes replace each other's changes.
 */
export const update = Effect.fn("TelemetrySettings.update")(function* (
  f: (settings: TelemetrySettings) => TelemetrySettings
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { uuidV4 } = yield* SecureRandom.SecureRandom
  const { telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
  const directory = path.dirname(telemetrySettingsPath)
  yield* fs.makeDirectory(directory, { recursive: true })
  return yield* pipe(
    Effect.fnUntraced(function* (content: string | undefined) {
      const settings =
        content === undefined
          ? { id: yield* uuidV4(), enabled: true }
          : yield* pipe(content, JsonString.decode(TelemetrySettings))
      return yield* pipe(f(settings), JsonString.encode(TelemetrySettings))
    }),
    AtomicFile.update(directory, path.basename(telemetrySettingsPath)),
    Effect.flatMap(JsonString.decode(TelemetrySettings)),
    Effect.provide(Mutex.layer(directory))
  )
})

/** The saved settings, which fails when there are none. Nothing is saved. */
export const read = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const { telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
  return yield* fs.readFileString(telemetrySettingsPath).pipe(Effect.flatMap(JsonString.decode(TelemetrySettings)))
})

/** The saved settings. A machine that has none gets new ones saved, with telemetry on. */
export const load = read.pipe(
  Effect.catchReason("PlatformError", "NotFound", () => update(Function.identity)),
  Effect.withSpan("TelemetrySettings.load")
)
