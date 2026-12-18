import { Array, Context, Effect, Layer, Option, Path } from "effect"

import * as DecisionModel from "../DecisionModel.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Legacy from "../Legacy/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightErrorReason } from "./PreflightErrorReason.ts"

/** Provides the configuration and the decision model it names, failing with every reason the project's setup keeps Traits from running. */
export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const { root } = yield* GitRoot
    const path = yield* Path.Path
    const store = yield* TraitsState.TraitsStateStore
    const configPath = path.join(root, TraitsConfig.filename)
    const state: ReadonlyArray<PreflightErrorReason> = yield* store.read.pipe(
      Effect.as(Array.empty<PreflightErrorReason>()),
      Effect.catchTag("SchemaError", (cause) =>
        Effect.succeed([
          PreflightErrorReason.cases.StateInvalid.make({ path: path.join(root, TraitsState.filename), cause })
        ])
      )
    )
    const paths = yield* Legacy.traits
    const others = Array.isReadonlyArrayNonEmpty(paths)
      ? [...state, PreflightErrorReason.cases.TraitsLegacy.make({ paths })]
      : state
    const fail = (reason: PreflightErrorReason) => Effect.fail(PreflightError.make({ reasons: [reason, ...others] }))
    const config = yield* TraitsConfig.load.pipe(
      Effect.catchTag("SchemaError", (cause) =>
        fail(PreflightErrorReason.cases.ConfigInvalid.make({ path: configPath, cause }))
      ),
      Effect.catchReason("PlatformError", "NotFound", () =>
        Legacy.config.pipe(
          Effect.map(
            Option.match({
              onNone: () => PreflightErrorReason.cases.ConfigMissing.make({ path: configPath }),
              onSome: (legacy) => PreflightErrorReason.cases.ConfigLegacy.make({ path: configPath, legacy })
            })
          ),
          Effect.flatMap(fail)
        )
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
    if (Array.isReadonlyArrayNonEmpty(others)) {
      return yield* PreflightError.make({ reasons: others })
    }
    return Context.add(model, TraitsConfig.CurrentTraitsConfig, config)
  }).pipe(Effect.withSpan("Preflight.layer"))
)

/** Checks the setup without keeping what the check built. */
export const run = Layer.build(layer).pipe(Effect.scoped, Effect.asVoid, Effect.withSpan("Preflight.run"))
