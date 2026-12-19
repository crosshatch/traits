#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Effect, Layer } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { FetchHttpClient } from "effect/http"
import { UserDirectories } from "effect/persistence"

import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Telemetry from "../Telemetry/index.ts"
import * as TraitsEnv from "../TraitsEnv.ts"
import * as Cli from "./Cli.ts"
import * as NonInteractive from "./NonInteractive.ts"

Cli.run.pipe(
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
