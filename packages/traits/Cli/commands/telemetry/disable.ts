import { Console, Effect, MutableRef } from "effect"
import { Command } from "effect/cli"

import * as Telemetry from "../../../Telemetry/index.ts"

export const disable = Command.make("disable").pipe(
  Command.withDescription(
    "Turns off the reporting of usage from this machine, after reporting that it was turned off."
  ),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Disable")(function* () {
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false }))
      yield* Effect.map(Telemetry.TelemetryClient.OptedOut, MutableRef.set(true))
      yield* Console.log("Telemetry is off.")
    })
  )
)
