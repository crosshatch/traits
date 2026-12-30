import * as Command from "effect/cli/Command"

import { disable, enable } from "./acquired/ruling.ts"
import { status } from "./acquired/status.ts"
import { verify } from "./acquired/verify.ts"

export const acquired = Command.make("acquired").pipe(
  Command.withShortDescription("See and change the rulings on traits shared from outside the project."),
  Command.withDescription(
    "Traits in places Git does not list for the project, such as submodules and ignored directories like node_modules, are checked against only once enabled. An agent connected to the Traits MCP server reviews them with you one at a time, and these commands list them and rule on one by name. Each ruling is saved in traits-lock.json with the digest of the definition it was given on, so a trait whose definition changes is left out until it is reviewed again."
  ),
  Command.withSubcommands([status, enable, disable, verify])
)
