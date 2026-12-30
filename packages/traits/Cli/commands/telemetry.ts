import * as Command from "effect/cli/Command"

import { disable } from "./telemetry/disable.ts"
import { enable } from "./telemetry/enable.ts"
import { status } from "./telemetry/status.ts"

export const telemetry = Command.make("telemetry").pipe(
  Command.withShortDescription("View or change anonymous usage reporting."),
  Command.withDescription(
    "Shows or changes whether Traits reports anonymous usage from this machine. What is reported is listed in docs/telemetry.md of the package."
  ),
  Command.withSubcommands([status, enable, disable])
)
