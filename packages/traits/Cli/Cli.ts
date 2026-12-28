import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as Git from "../Git/index.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as TraitsSession from "../TraitsSession.ts"
import { allowance } from "./commands/allowance.ts"
import { baseline } from "./commands/baseline.ts"
import { check } from "./commands/check/check.ts"
import { inheritance } from "./commands/inheritance.ts"
import { journal } from "./commands/journal.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp/mcp.ts"
import { prune } from "./commands/prune.ts"
import { pull } from "./commands/pull.ts"
import { telemetry } from "./commands/telemetry.ts"
import { tensions } from "./commands/tensions/tensions.ts"
import * as Display from "./Display.ts"

const project = Layer.merge(Git.layer, TraitsSession.layer)

/** Show the update notice before any prompts or command output. */
export const run = Display.updateWarning.pipe(
  Effect.andThen(
    Command.make("traits").pipe(
      Command.withSubcommands([
        allowance.pipe(Command.provide(project)),
        baseline.pipe(Command.provide(project)),
        check.pipe(Command.provide(project)),
        inheritance.pipe(Command.provide(project)),
        journal.pipe(Command.provide(project)),
        list.pipe(Command.provide(project)),
        mcp.pipe(Command.provide(project)),
        prune.pipe(Command.provide(project)),
        pull.pipe(Command.provide(project)),
        telemetry,
        tensions.pipe(Command.provide(project))
      ]),
      Command.run({ version: PackageJson.version })
    )
  ),
  Effect.withSpan("Cli.run")
)
