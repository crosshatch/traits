#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect, Layer } from "effect"
import { Command } from "effect/cli"
import { Digest, SecureRandom } from "effect/crypto"
import { FetchHttpClient } from "effect/http"
import { UserDirectories } from "effect/persistence"

import PackageJson from "../package.json" with { type: "json" }
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Telemetry from "../Telemetry/index.ts"
import * as TraitsEnv from "../TraitsEnv.ts"
import { evaluate } from "./commands/evaluate/evaluate.ts"
import { list } from "./commands/list.ts"
import { mcp } from "./commands/mcp.ts"
import { telemetry } from "./commands/telemetry.ts"
import * as NonInteractive from "./NonInteractive.ts"

Command.make("traits").pipe(
  Command.withSubcommands([evaluate, list, mcp, telemetry]),
  Command.run({ version: PackageJson.version }),
  Effect.provide(
    Telemetry.layer.pipe(
      Layer.provideMerge(NonInteractive.layer),
      Layer.provideMerge(TraitsEnv.layer),
      Layer.provideMerge(
        Layer.mergeAll(
          NodeServices.layer,
          FetchHttpClient.layer,
          Digest.layerWebCrypto,
          SecureRandom.layerWebCrypto,
          UserDirectories.layer,
          DefaultSegmenter.layer
        )
      )
    )
  ),
  NodeRuntime.runMain
)
