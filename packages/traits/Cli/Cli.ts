import { Effect } from "effect"
import { Command } from "effect/cli"

import PackageJson from "../package.json" with { type: "json" }
import * as UpdateNotice from "../UpdateNotice.ts"
import { allowance } from "./commands/allowance.ts"
import { check } from "./commands/check/check.ts"
import { journal } from "./commands/journal.ts"
import { list } from "./commands/list.ts"
import { login } from "./commands/login.ts"
import { mcp } from "./commands/mcp.ts"
import { prune } from "./commands/prune.ts"
import { telemetry } from "./commands/telemetry.ts"
import * as Display from "./Display.ts"

// Show the update notice before any prompts or command output.
export const run = Display.updateWarning.pipe(
  Effect.andThen(
    Command.make("traits").pipe(
      Command.withSubcommands([allowance, check, journal, list, login, mcp, prune, telemetry]),
      Command.run({ version: PackageJson.version })
    )
  ),
  Effect.provide(UpdateNotice.layer),
  Effect.withSpan("Cli.run")
)
