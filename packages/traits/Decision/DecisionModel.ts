import { Effect, Layer } from "effect"
import { DecisionModel } from "effect/ai"

import { DeferredClient, type ModelReference, ProviderClient, type ProviderLayers } from "../Provider/index.ts"

const layers = {
  openai: Effect.fn("DecisionModel.openai")(function* (model: string) {
    const client = yield* ProviderClient.openai
    return Effect.promise(() => import("@effect/ai-openai")).pipe(
      Effect.map(({ OpenAiDecisionModel }) => OpenAiDecisionModel.layer({ model })),
      Layer.unwrap,
      Layer.provide(client)
    )
  }),
  openrouter: Effect.fn("DecisionModel.openrouter")(function* (model: string) {
    const client = yield* ProviderClient.openrouter
    return Effect.promise(() => import("@effect/ai-openrouter")).pipe(
      Effect.map(({ OpenRouterDecisionModel }) => OpenRouterDecisionModel.layer({ model })),
      Layer.unwrap,
      Layer.provide(client)
    )
  }),
  cloudflare: Effect.fn("DecisionModel.cloudflare")(function* (model: string) {
    const client = yield* ProviderClient.cloudflare
    return Effect.promise(() => import("@effect/ai-cloudflare")).pipe(
      Effect.map(({ CloudflareDecisionModel }) => CloudflareDecisionModel.layer({ model })),
      Layer.unwrap,
      Layer.provide(client)
    )
  })
} satisfies ProviderLayers<DecisionModel.DecisionModel>

/** The decision model, with its credentials validated now and its client built on the first request. */
export const layer = ({ provider, model }: ModelReference) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    Effect.gen(function* () {
      const modelLayer = yield* layers[provider](model)
      const client = yield* DeferredClient.make(DecisionModel.DecisionModel, modelLayer)
      return DecisionModel.DecisionModel.of({
        [DecisionModel.TypeId]: DecisionModel.TypeId,
        decide: (definition, options) => Effect.flatMap(client, (model) => model.decide(definition, options)),
        decideSettled: (definition, options) =>
          Effect.flatMap(client, (model) => model.decideSettled(definition, options))
      })
    })
  )
