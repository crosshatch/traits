import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Array, Config, Effect, Layer, Option } from "effect"
import { Digest, SecureRandom } from "effect/crypto"
import { FetchHttpClient } from "effect/http"
import { UserDirectories } from "effect/persistence"

import { DatabaseProvider } from "../Database/index.ts"
import { LocalDatabase } from "../Local/index.ts"
import * as DefaultSegmenter from "../Segmentation/DefaultSegmenter/index.ts"
import * as Telemetry from "../Telemetry/index.ts"
import * as TraitsEnv from "../TraitsEnv.ts"
import * as UpdateNotice from "../UpdateNotice.ts"
import * as Cli from "./Cli.ts"
import * as NonInteractive from "./NonInteractive.ts"

Effect.gen(function* () {
  const directory = yield* Config.NonEmptyString("TRAITS_DATABASE_DIR").pipe(Config.option)
  const database = Option.match(directory, {
    onNone: () => LocalDatabase.layerFromGitRoot,
    onSome: LocalDatabase.layerFromDirectory
  })
  return yield* Cli.run.pipe(
    Effect.provideService(DatabaseProvider, database),
    Effect.provide(
      Array.some(process.argv, (arg) => arg === "--help" || arg === "-h" || arg === "--version" || arg === "-v")
        ? Layer.succeed(UpdateNotice.UpdateNotice, Option.none())
        : UpdateNotice.layerCached
    )
  )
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
