import { Effect, Layer } from "effect"

import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as JsonSchema from "../util/JsonSchema.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** Provides the configuration, failing with the issue that says why it could not be used. */
export const layerConfiguration = Layer.effect(
  TraitsConfig.CurrentTraitsConfig,
  Effect.gen(function* () {
    const path = yield* TraitsConfig.path
    return yield* TraitsConfig.load.pipe(
      Effect.catchTags({
        SchemaError: Effect.fnUntraced(function* (cause) {
          const schema = yield* JsonSchema.make(TraitsConfig.TraitsConfig, "Traits configuration")
          return yield* PreflightError.make({
            issues: [PreflightIssue.cases.ConfigInvalid.make({ path, cause, schema })]
          })
        })
      }),
      Effect.catchReason(
        "PlatformError",
        "NotFound",
        Effect.fnUntraced(function* () {
          const schema = yield* JsonSchema.make(TraitsConfig.TraitsConfig, "Traits configuration")
          return yield* PreflightError.make({ issues: [PreflightIssue.cases.ConfigMissing.make({ path, schema })] })
        })
      )
    )
  })
)
