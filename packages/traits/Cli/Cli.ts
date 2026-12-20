import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import * as GitRoot from "../Git/GitRoot.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as ProjectLock from "../ProjectLock/index.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import { allowance } from "./commands/allowance.ts"
import { evaluate } from "./commands/evaluate/evaluate.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp.ts"
import { telemetry } from "./commands/telemetry.ts"
import * as Display from "./Display.ts"

/** Everything a command reads and writes in the checkout: its root, its database, and what is kept in them. */
export const layer = Layer.mergeAll(AssessmentStore.layer, TraitsJournal.layerFromFs, TraitsSession.layer).pipe(
  Layer.provideMerge(ProjectLock.layer),
  Layer.provideMerge(Database.layer),
  Layer.provideMerge(GitRoot.layer)
)

// Show the update notice before any prompts or command output.
export const run = Display.updateWarning.pipe(
  Effect.andThen(
    Command.make("traits").pipe(
      Command.withSubcommands([allowance, evaluate, list, mcp, telemetry]),
      Command.provide(layer),
      Command.run({ version: PackageJson.version })
    )
  ),
  Effect.provide(UpdateNotice.layer),
  Effect.withSpan("Cli.run")
)
