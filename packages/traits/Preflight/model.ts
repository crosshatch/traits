import * as AiDecisionModel from "effect/ai/DecisionModel"
import * as Effect from "effect/Effect"

import { DecisionModel } from "../Decision/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import { requireCredentials } from "./credentials.ts"

/** The configured decision model, failing with the issue that names the credentials it lacks. */
export const model = Effect.gen(function* () {
  const { models } = yield* TraitsConfig.CurrentTraitsConfig
  const path = yield* TraitsConfig.path
  const { decision } = models
  return DecisionModel.layer(decision).pipe(
    requireCredentials(AiDecisionModel.DecisionModel, { path, role: "decision", provider: decision.provider })
  )
}).pipe(Effect.withSpan("Preflight.model"))
