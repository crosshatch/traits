import { Effect } from "effect"
import { Command } from "effect/cli"

import PackageJson from "../package.json" with { type: "json" }
import * as TraitsVersion from "../TraitsVersion.ts"
import { evaluate } from "./commands/evaluate/evaluate.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp.ts"
import { telemetry } from "./commands/telemetry.ts"
import * as Display from "./Display.ts"

export const run = Command.make("traits").pipe(
  Command.withSubcommands([evaluate, list, mcp, telemetry]),
  Command.run({ version: PackageJson.version }),
  // Argument parsing can prompt, so warn before the command starts.
  (command) => Effect.andThen(Display.updateWarning, command),
  Effect.provide(TraitsVersion.UpdateNotice.layer)
)
