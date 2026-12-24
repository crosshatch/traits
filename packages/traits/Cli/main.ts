#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { Config, Effect, Layer, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { FetchHttpClient } from "effect/http"
import { UserDirectories } from "effect/persistence"

import { DatabaseProvider } from "../Database/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Telemetry from "../Telemetry/index.ts"
import * as TraitsEnv from "../TraitsEnv.ts"
import * as Cli from "./Cli.ts"
import * as NonInteractive from "./NonInteractive.ts"

Effect.gen(function* () {
  const directory = yield* Config.NonEmptyString("TRAITS_DATABASE_DIR").pipe(Config.option)
  const database = Option.match(directory, {
    onNone: () => LocalDatabase.layerFromGitRoot,
    onSome: LocalDatabase.layerAt
  })
  return yield* Cli.run.pipe(Effect.provideService(DatabaseProvider, database))
}).pipe(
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
