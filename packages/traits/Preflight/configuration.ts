import { Effect, Layer } from "effect"

import * as TraitsConfig from "../TraitsConfig/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/**
 * Provides the configuration, failing with the issue that says why it could not be used. Enough on its own for commands
 * that need no decision model.
 */
export const configuration = Layer.effect(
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
