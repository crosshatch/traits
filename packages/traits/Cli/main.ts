#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect } from "effect"
import { Command } from "effect/cli"
import { Digest } from "effect/crypto"
import { FetchHttpClient } from "effect/http"

import PackageJson from "../package.json" with { type: "json" }
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import { evaluate } from "./commands/evaluate.ts"
import { mcp } from "./commands/mcp.ts"
import * as NonInteractive from "./NonInteractive.ts"

Command.make("traits").pipe(
  Command.withSubcommands([evaluate, mcp]),
  Command.run({ version: PackageJson.version }),
  Effect.provide([
    NodeServices.layer,
    FetchHttpClient.layer,
    Digest.layerWebCrypto,
    DefaultSegmenter.layer,
    NonInteractive.layer
  ]),
  NodeRuntime.runMain
)
