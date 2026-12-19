import { Command } from "effect/cli"

import { files } from "./list/files.ts"
import { traits } from "./list/traits.ts"

export const list = Command.make("list").pipe(
  Command.withDescription("Show selected traits or files as a tree."),
  Command.withSubcommands([traits, files])
)
