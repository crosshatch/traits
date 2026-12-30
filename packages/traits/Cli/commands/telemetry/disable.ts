import * as Command from "effect/cli/Command"
import * as Effect from "effect/Effect"
import * as MutableRef from "effect/MutableRef"

import * as Telemetry from "../../../Telemetry/index.ts"
import * as Display from "../../Display.ts"

export const disable = Command.make("disable").pipe(
  Command.withDescription(
    "Turns off the reporting of usage from this machine, after reporting that it was turned off."
  ),
  Command.withHandler(
    Effect.fn("Cli.Telemetry.Disable")(function* () {
      yield* Telemetry.TelemetrySettings.update((settings) => ({ ...settings, enabled: false }))
      yield* Effect.map(Telemetry.TelemetryClient.OptedOut, MutableRef.set(true))
      yield* Display.log("Telemetry is off.")
    })
  )
)
