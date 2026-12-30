import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"

import * as Telemetry from "../../../Telemetry/index.ts"
import * as TraitsEnv from "../../../TraitsEnv.ts"
import * as Display from "../../Display.ts"

export const enable = Command.make("enable").pipe(
  Command.withDescription("Turns on the reporting of usage from this machine."),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Enable")(function* () {
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: true }))
      const { doNotTrack } = yield* TraitsEnv.TraitsEnv
      yield* Display.log(`Telemetry is on${doNotTrack ? ", but stays off while DO_NOT_TRACK is set" : ""}.`)
    })
  )
)
