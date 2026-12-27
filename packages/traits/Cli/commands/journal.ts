import { Command } from "effect/cli"

import { ProjectStore } from "../../Local/index.ts"
import * as Experimental from "../Experimental.ts"
import { disable } from "./journal/disable.ts"
import { enable } from "./journal/enable.ts"
import { status } from "./journal/status.ts"

export const journal = Command.make("journal").pipe(
  Command.withShortDescription("View or change whether trait changes are recorded in traits.journal."),
  Command.withDescription(
    "Shows or changes whether Traits records each trait change made through evolve or --fix-uncertain in traits.journal, with every version of the changed traits and the reason for the change. Recording is off until turned on, and the setting is saved in the main working tree's traits.sqlite, so the worktrees of the repository share it."
  ),
  Command.withSubcommands([status, enable, disable]),
  Experimental.command,
  Command.provide(ProjectStore.layer)
)
