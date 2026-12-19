import { Context, Effect, Layer, Path } from "effect"

import * as DecisionModel from "../DecisionModel.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

/** Checks the project configuration and credentials before providing the decision model. */
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const path = yield* Path.Path
    const configPath = path.join(root, TraitsConfig.filename)
    const fail = (reason: PreflightErrorReason) => PreflightError.make({ reason })
    const config = yield* TraitsConfig.load.pipe(
      Effect.catchTag("SchemaError", (cause) =>
        fail(PreflightErrorReason.cases.ConfigInvalid.make({ path: configPath, cause }))
      ),
      Effect.catchReason("PlatformError", "NotFound", () =>
        fail(PreflightErrorReason.cases.ConfigMissing.make({ path: configPath }))
      )
    )
    const { decision } = config.models
    const model = yield* Layer.build(DecisionModel.layer(decision)).pipe(
      Effect.catchTag("CredentialsError", ({ variables }) =>
        fail(
          PreflightErrorReason.cases.CredentialsMissing.make({
            path: configPath,
            provider: decision.provider,
            variables
          })
        )
      )
    )
    return Context.add(model, TraitsConfig.CurrentTraitsConfig, config)
  }).pipe(Effect.withSpan("Preflight.layer"))
)

/** Checks the setup without keeping what the check built. */
export const run = Layer.build(layer).pipe(Effect.scoped, Effect.asVoid, Effect.withSpan("Preflight.run"))
