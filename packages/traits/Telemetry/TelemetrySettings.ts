import * as Console from "effect/Console"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { identity, pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as S from "effect/Schema"

import * as TraitsEnv from "../TraitsEnv.ts"
import * as AtomicFile from "../util/AtomicFile.ts"
import * as JsonString from "../util/JsonString.ts"

/** What a machine remembers about telemetry between runs, keeping fields this version does not know for other versions of Traits. */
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

/** Saves what the function makes of the saved settings, or of new ones when none are saved, replacing the file whole. */
export const update = Effect.fn("TelemetrySettings.update")(function* (
  f: (settings: TelemetrySettings) => TelemetrySettings
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const { uuidV4 } = yield* SecureRandom.SecureRandom
  const { telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
  yield* fs.makeDirectory(path.dirname(telemetrySettingsPath), { recursive: true })
  const content = yield* fs
    .readFileString(telemetrySettingsPath)
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.undefined))
  const settings = yield* content === undefined
    ? Effect.map(uuidV4(), (id) => ({ id, enabled: true }))
    : pipe(content, JsonString.decode(TelemetrySettings))
  const next = f(settings)
  yield* pipe(next, JsonString.encode(TelemetrySettings), Effect.flatMap(AtomicFile.write(telemetrySettingsPath)))
  return next
})

/** The saved settings, which fails when there are none. Nothing is saved. */
export const read = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const { telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
  return yield* fs.readFileString(telemetrySettingsPath).pipe(Effect.flatMap(JsonString.decode(TelemetrySettings)))
})

/** What a machine is told once, on standard error, when its settings are first saved. */
export const notice =
  "Traits reports anonymous usage, and nothing of your project. Turn it off with `traits telemetry disable` or DO_NOT_TRACK=1. See https://traits.sh/docs/telemetry."

/** The saved settings. A machine that has none gets new ones saved, with telemetry on, and is told so. */
export const load = read.pipe(
  Effect.catchReason("PlatformError", "NotFound", () => Effect.tap(update(identity), Console.error(notice))),
  Effect.withSpan("TelemetrySettings.load")
)
