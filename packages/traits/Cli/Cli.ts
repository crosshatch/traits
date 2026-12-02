import { Command } from "effect/cli"

import PackageJson from "../package.json" with { type: "json" }
import { migrate } from "./commands/migrate.ts"
import { run } from "./commands/run.ts"
import { upgrade } from "./commands/upgrade.ts"

export const Cli = Command.make("traits").pipe(
  Command.withDescription("Commands for working with traits."),
  Command.withSubcommands([migrate, run, upgrade]),
  Command.run({ version: PackageJson.version })
)
