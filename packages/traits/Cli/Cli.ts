import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import * as AssessmentStore from "../AssessmentStore.ts"
import * as Database from "../Database/index.ts"
import * as GitRoot from "../Git/GitRoot.ts"
import PackageJson from "../package.json" with { type: "json" }
import * as ProjectLock from "../ProjectLock/index.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import { evaluate } from "./commands/evaluate/evaluate.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp.ts"
import { telemetry } from "./commands/telemetry.ts"
import * as Display from "./Display.ts"

/** Everything a command reads and writes in the checkout: its root, its database, and what is kept in them. */
export const layer = Layer.merge(AssessmentStore.layer, TraitsJournal.layerFromFs).pipe(
  Layer.provideMerge(ProjectLock.layer),
  Layer.provideMerge(Database.layer),
  Layer.provideMerge(GitRoot.layer)
)

// Argument parsing can prompt, so warn before the command starts.
export const run = Display.updateWarning.pipe(
  Effect.andThen(
    Command.make("traits").pipe(
      Command.withSubcommands([evaluate, list, mcp, telemetry]),
      Command.provide(layer),
      Command.run({ version: PackageJson.version })
    )
  ),
  Effect.provide(UpdateNotice.layer)
)
