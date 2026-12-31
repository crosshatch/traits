import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import { GitFiles } from "../Git/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

const layerConfig = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  Effect.gen(function* () {
    const path = yield* TraitsConfig.path
    return yield* TraitsConfig.load.pipe(
      Effect.catchTags({
        SchemaError: (cause) =>
          PreflightError.make({ issues: [PreflightIssue.cases.ConfigInvalid.make({ path, cause })] })
      }),
      Effect.catchReason("PlatformError", "NotFound", () =>
        PreflightError.make({ issues: [PreflightIssue.cases.ConfigMissing.make({ path })] })
      )
    )
  })
)

const layerLock = Layer.effect(
  TraitsLock.CurrentTraitsLock,
  Effect.gen(function* () {
    const path = yield* TraitsLock.path
    return yield* TraitsLock.load.pipe(
      Effect.catchTags({
        SchemaError: (cause) =>
          PreflightError.make({ issues: [PreflightIssue.cases.LockInvalid.make({ path, cause })] })
      })
    )
  })
)

/** Provides the configuration, the rulings of the lock file and what Git lists for the project, failing with the issue that says why the configuration or the rulings could not be used. */
export const layerConfiguration = Layer.mergeAll(layerConfig, layerLock, GitFiles.layer)
