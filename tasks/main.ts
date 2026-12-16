import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { Command } from "effect/cli"
import { FetchHttpClient } from "effect/http"

import { clean } from "./clean.ts"
import { codegen } from "./codegen.ts"
import { syncRepos } from "./sync-repos.ts"

Command.make("tasks").pipe(
  Command.withSubcommands([clean, codegen, syncRepos]),
  Command.run({ version: "~" }),
  Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
  NodeRuntime.runMain
)
