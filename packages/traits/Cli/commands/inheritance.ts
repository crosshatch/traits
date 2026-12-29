import { Command } from "effect/cli"

import { disable, enable } from "./inheritance/ruling.ts"
import { status } from "./inheritance/status.ts"
import { verify } from "./inheritance/verify.ts"

export const inheritance = Command.make("inheritance").pipe(
  Command.withShortDescription("See and change the rulings on traits shared from outside the project."),
  Command.withDescription(
    "Traits in places Git does not list for the project, such as submodules and ignored directories like node_modules, are checked against only once enabled. An agent connected to the Traits MCP server reviews them with you one at a time, and these commands list them and rule on one by name. Each ruling is saved in traits.json with the digest of the definition it was given on, so a trait whose definition changes is left out until it is reviewed again."
  ),
  Command.withSubcommands([status, enable, disable, verify])
)
