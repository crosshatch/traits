import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"

import * as Telemetry from "../../../Telemetry/index.ts"
import * as TraitsEnv from "../../../TraitsEnv.ts"
import * as Display from "../../Display.ts"

export const status = Command.make("status").pipe(
  Command.withDescription("Says whether usage is reported from this machine, and what turns reporting off when not."),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Status")(function* () {
      const { doNotTrack, telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
      if (doNotTrack) {
        return yield* Display.log("Telemetry is off, because DO_NOT_TRACK is set.")
      }
      const settings = yield* Effect.result(Telemetry.TelemetrySettings.load)
      if (Result.isFailure(settings)) {
        const { failure } = settings
        const reason = failure._tag === "SchemaError" ? "The settings file is invalid." : failure.message
        return yield* Display.log(`Telemetry is off. Could not load ${telemetrySettingsPath}. ${reason}`)
      }
      yield* Display.log(
        `Telemetry is ${settings.success.enabled ? "on" : `off, as saved in ${telemetrySettingsPath}`}.`
      )
    })
  )
)
