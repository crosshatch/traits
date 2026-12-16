#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { Command } from "effect/cli"

import PackageJson from "../package.json" with { type: "json" }
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/DefaultSegmenter.ts"
import { evaluate } from "./commands/evaluate.ts"

Command.make("traits").pipe(
  Command.withSubcommands([evaluate]),
  Command.run({ version: PackageJson.version }),
  Effect.provide([NodeServices.layer, DefaultSegmenter.layer]),
  NodeRuntime.runMain
)
