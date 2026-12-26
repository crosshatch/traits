import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as Git from "../Git/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as TraitsSession from "../TraitsSession.ts"
import { allowance } from "./commands/allowance.ts"
import { baseline } from "./commands/baseline.ts"
import { check } from "./commands/check/check.ts"
import { journal } from "./commands/journal.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp/mcp.ts"
import { prune } from "./commands/prune.ts"
import { pull } from "./commands/pull.ts"
import { telemetry } from "./commands/telemetry.ts"
import { tensions } from "./commands/tensions/tensions.ts"
import * as Display from "./Display.ts"

/** Show the update notice before any prompts or command output. */
export const run = Display.updateWarning.pipe(
  Effect.andThen(
    Command.make("traits").pipe(
      Command.withSubcommands([allowance, baseline, check, journal, list, mcp, prune, pull, telemetry, tensions]),
      Command.provide(Layer.merge(Git.layer, TraitsSession.layer)),
      Command.run({ version: PackageJson.version })
    )
  ),
  Effect.withSpan("Cli.run")
)
