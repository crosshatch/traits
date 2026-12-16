#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { Command } from "effect/cli"
import { Digest } from "effect/crypto"

import PackageJson from "../package.json" with { type: "json" }
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { evaluate } from "./commands/evaluate.ts"

Command.make("traits").pipe(
  Command.withSubcommands([evaluate]),
  Command.run({ version: PackageJson.version }),
  Effect.provide([NodeServices.layer, Digest.layerWebCrypto, DefaultSegmenter.layer]),
  NodeRuntime.runMain
)
