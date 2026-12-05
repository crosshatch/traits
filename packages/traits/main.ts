import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import { check } from "./commands/check.ts"
import PackageJson from "./package.json" with { type: "json" }
import * as Repository from "./Repository.ts"
import * as GitHubActions from "./util/GitHubActions.ts"

Command.make("traits").pipe(
  Command.withSubcommands([check]),
  Command.run({ version: PackageJson.version }),
  Effect.provide([Layer.provideMerge(Repository.layerCwd, NodeServices.layer), GitHubActions.layer]),
  NodeRuntime.runMain
)
