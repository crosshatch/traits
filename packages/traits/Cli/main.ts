import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect, Layer } from "effect"
import { Command } from "effect/cli"

import PackageJson from "../package.json" with { type: "json" }
import * as Repository from "../Repository.ts"
import * as DaemonPaths from "../Daemon/DaemonPaths.ts"
import * as GitHubActions from "../util/GitHubActions.ts"
import { check } from "./commands/check.ts"
import { daemon } from "./commands/daemon.ts"

Command.make("traits").pipe(
  Command.withSubcommands([check, daemon]),
  Command.run({ version: PackageJson.version }),
  Effect.provide([
    Layer.provideMerge(Layer.mergeAll(Repository.layerCwd, DaemonPaths.layer), NodeServices.layer),
    GitHubActions.layer
  ]),
  NodeRuntime.runMain
)
