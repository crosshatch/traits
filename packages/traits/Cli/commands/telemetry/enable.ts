import { Effect } from "effect"
import { Command } from "effect/cli"

import * as Telemetry from "../../../Telemetry/index.ts"
import * as TraitsEnv from "../../../TraitsEnv.ts"
import * as Display from "../../Display.ts"

export const enable = Command.make("enable").pipe(
  Command.withDescription("Turns on the reporting of usage from this machine."),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Enable")(function* () {
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: true }))
      const { doNotTrack } = yield* TraitsEnv.TraitsEnv
      yield* Display.log(doNotTrack ? "Telemetry is on, but stays off while DO_NOT_TRACK is set." : "Telemetry is on.")
    })
  )
)
