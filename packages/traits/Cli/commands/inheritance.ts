import { Command } from "effect/cli"

import { review } from "./inheritance/review/review.ts"
import { disable, enable } from "./inheritance/ruling.ts"
import { status } from "./inheritance/status.ts"
import { verify } from "./inheritance/verify.ts"

export const inheritance = Command.make("inheritance").pipe(
  Command.withShortDescription("Review traits shared from outside the project, such as submodules and packages."),
  Command.withDescription(
    "Traits in places Git does not list for the project, such as submodules and ignored directories like node_modules, are checked against only once enabled here. Each ruling is saved in traits.json with the digest of the definition it was given on, so a trait whose definition changes is left out until it is reviewed again."
  ),
  Command.withSubcommands([review, status, enable, disable, verify])
)
