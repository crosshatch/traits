import { Command } from "effect/cli"

import * as Preflight from "../../Preflight/index.ts"
import { files } from "./list/files.ts"
import { traits } from "./list/traits.ts"

export const list = Command.make("list").pipe(
  Command.withDescription("Show selected traits or files as a tree."),
  Command.withSubcommands([traits, files]),
  Command.provide(Preflight.configuration)
)
