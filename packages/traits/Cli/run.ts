import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as Digest from "effect/crypto/Digest"
import * as SecureRandom from "effect/crypto/SecureRandom"
import * as Effect from "effect/Effect"
import * as FetchHttpClient from "effect/http/FetchHttpClient"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Option from "effect/Option"
import * as UserDirectories from "effect/persistence/UserDirectories"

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
    onSome: (directory) => LocalDatabase.layerFromDirectory(directory, { backup: true })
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
  // Standard output holds only what a command prints.
  Effect.provideService(Logger.LogToStderr, true),
  NodeRuntime.runMain
)
