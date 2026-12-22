import { Layer } from "effect"
import { Command } from "effect/cli"

import * as GitRoot from "../../Git/GitRoot.ts"
import * as Preflight from "../../Preflight/index.ts"
import { files } from "./list/files.ts"
import { traits } from "./list/traits.ts"

export const list = Command.make("list").pipe(
  Command.withDescription("Show selected traits or files as a tree."),
  Command.withSubcommands([traits, files]),
  Command.provide(Preflight.configuration.pipe(Layer.provideMerge(GitRoot.layer)))
)
