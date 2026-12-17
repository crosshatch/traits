import { Context, Effect, Layer, Path } from "effect"

import * as DecisionModel from "../DecisionModel.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

const { ConfigMissing, ConfigInvalid, CredentialsMissing, LockInvalid } = PreflightErrorReason.cases

/** Provides the configuration and the decision model it names, failing with every reason the project's setup keeps Traits from running. */
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const path = yield* Path.Path
    const store = yield* TraitsLock.TraitsLockStore
    const configPath = path.join(root, TraitsConfig.filename)
    const lock = yield* store.read.pipe(
      Effect.as(undefined),
      Effect.catchTag("SchemaError", (cause) =>
        Effect.succeed(LockInvalid.make({ path: path.join(root, TraitsLock.filename), cause }))
      )
    )
    const fail = (reason: PreflightErrorReason) =>
      Effect.fail(PreflightError.make({ reasons: [reason, ...(lock === undefined ? [] : [lock])] }))
    const config = yield* TraitsConfig.load.pipe(
      Effect.catchTag("SchemaError", (cause) => fail(ConfigInvalid.make({ path: configPath, cause }))),
      Effect.catchReason("PlatformError", "NotFound", () => fail(ConfigMissing.make({ path: configPath })))
    )
    const { decision } = config.models
    const model = yield* Layer.build(DecisionModel.layer(decision)).pipe(
      Effect.catchTag("CredentialsError", ({ variables }) =>
        fail(CredentialsMissing.make({ path: configPath, provider: decision.provider, variables }))
      )
    )
    if (lock !== undefined) {
      return yield* PreflightError.make({ reasons: [lock] })
    }
    return Context.add(model, TraitsConfig.CurrentTraitsConfig, config)
  }).pipe(Effect.withSpan("Preflight.layer"))
)

/** Checks the setup without keeping what the check built. */
export const run = Layer.build(layer).pipe(Effect.scoped, Effect.asVoid, Effect.withSpan("Preflight.run"))
