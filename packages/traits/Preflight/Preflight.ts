import { Array, Context, Effect, Layer, Option, Path, SemVer } from "effect"

import * as DecisionModel from "../DecisionModel.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as TraitsVersion from "../TraitsVersion.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

const { ConfigMissing, ConfigInvalid, CredentialsMissing, LockInvalid, Outdated } = PreflightErrorReason.cases

/** Provides the configuration and the decision model it names, failing with every reason the project's setup keeps Traits from running. */
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const path = yield* Path.Path
    const store = yield* TraitsLock.TraitsLockStore
    const configPath = path.join(root, TraitsConfig.filename)
    const lock = store.read.pipe(
      Effect.as(Option.none()),
      Effect.catchTag("SchemaError", (cause) =>
        Effect.succeedSome(LockInvalid.make({ path: path.join(root, TraitsLock.filename), cause }))
      )
    )
    const outdated = Effect.map(
      TraitsVersion.updateAvailable,
      Option.map((latest) =>
        Outdated.make({ current: SemVer.format(TraitsVersion.current), latest: SemVer.format(latest) })
      )
    )
    const others: ReadonlyArray<PreflightErrorReason> = yield* Effect.all([lock, outdated], {
      concurrency: "unbounded"
    }).pipe(Effect.map(Array.getSomes))
    const fail = (reason: PreflightErrorReason) => Effect.fail(PreflightError.make({ reasons: [reason, ...others] }))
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
    if (Array.isReadonlyArrayNonEmpty(others)) {
      return yield* PreflightError.make({ reasons: others })
    }
    return Context.add(model, TraitsConfig.CurrentTraitsConfig, config)
  }).pipe(Effect.withSpan("Preflight.layer"))
)

/** Checks the setup without keeping what the check built. */
export const run = Layer.build(layer).pipe(Effect.scoped, Effect.asVoid, Effect.withSpan("Preflight.run"))
