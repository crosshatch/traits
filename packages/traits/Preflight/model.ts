import { Effect, Layer } from "effect"
import { DecisionModel as AiDecisionModel } from "effect/ai"

import * as DecisionModel from "../DecisionModel.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { PreflightError } from "./PreflightError.ts"
import { PreflightIssue } from "./PreflightIssue.ts"

/** The configured decision model, failing with the issue that names the credentials it lacks. */
export const model = Effect.gen(function* () {
  const config = yield* TraitsConfig.CurrentTraitsConfig
  const path = yield* TraitsConfig.path
  const { decision } = config.models
  return DecisionModel.layer(decision).pipe(
    Layer.catchTag("CredentialsError", ({ variables }) =>
      Layer.effect(
        AiDecisionModel.DecisionModel,
        PreflightError.make({
          issues: [PreflightIssue.cases.CredentialsMissing.make({ path, provider: decision.provider, variables })]
        })
      )
    )
  )
}).pipe(Effect.withSpan("Preflight.model"))
