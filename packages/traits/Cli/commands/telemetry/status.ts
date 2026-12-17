import { Console, Effect, Option } from "effect"
import { Command } from "effect/cli"

import * as Telemetry from "../../../Telemetry/index.ts"
import * as TraitsEnv from "../../../TraitsEnv.ts"

export const status = Command.make("status").pipe(
  Command.withDescription("Says whether usage is reported from this machine, and what turns reporting off when not."),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Status")(function* () {
      const { doNotTrack, telemetrySettingsPath } = yield* TraitsEnv.TraitsEnv
      if (doNotTrack) {
        return yield* Console.log("Telemetry is off, because DO_NOT_TRACK is set.")
      }
      const settings = yield* Effect.option(Telemetry.TelemetrySettings.load)
      if (Option.isNone(settings)) {
        return yield* Console.log(
          `Telemetry is off, because its settings cannot be read from or kept in ${telemetrySettingsPath}.`
        )
      }
      yield* Console.log(
        settings.value.enabled ? "Telemetry is on." : `Telemetry is off, as saved in ${telemetrySettingsPath}.`
      )
    })
  )
)
