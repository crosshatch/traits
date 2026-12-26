import { Effect, Layer } from "effect"
import { DecisionModel } from "effect/ai"

import { DeferredClient, type ModelReference, ProviderClient, type ProviderLayers } from "../Provider/index.ts"

const layers = {
  openai: Effect.fn("DecisionModel.openai")(function* (model: string) {
    const client = yield* ProviderClient.openai
    return Effect.gen(function* () {
      const { OpenAiDecisionModel } = yield* Effect.promise(() => import("@effect/ai-openai"))
      const clientLayer = yield* client
      return OpenAiDecisionModel.layer({ model }).pipe(Layer.provide(clientLayer))
    })
  }),
  openrouter: Effect.fn("DecisionModel.openrouter")(function* (model: string) {
    const client = yield* ProviderClient.openrouter
    return Effect.gen(function* () {
      const { OpenRouterDecisionModel } = yield* Effect.promise(() => import("@effect/ai-openrouter"))
      const clientLayer = yield* client
      return OpenRouterDecisionModel.layer({ model }).pipe(Layer.provide(clientLayer))
    })
  }),
  cloudflare: Effect.fn("DecisionModel.cloudflare")(function* (model: string) {
    const client = yield* ProviderClient.cloudflare
    return Effect.gen(function* () {
      const { CloudflareDecisionModel } = yield* Effect.promise(() => import("@effect/ai-cloudflare"))
      const clientLayer = yield* client
      return CloudflareDecisionModel.layer({ model }).pipe(Layer.provide(clientLayer))
    })
  })
} satisfies ProviderLayers<DecisionModel.DecisionModel>

/** The decision model, with its credentials validated now and its client built on the first request. */
export const layer = ({ provider, model }: ModelReference) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    Effect.gen(function* () {
      const load = yield* layers[provider](model)
      const client = yield* DeferredClient.make(DecisionModel.DecisionModel, load)
      return DecisionModel.DecisionModel.of({
        [DecisionModel.TypeId]: DecisionModel.TypeId,
        decide: (definition, options) => Effect.flatMap(client, (model) => model.decide(definition, options)),
        decideSettled: (definition, options) =>
          Effect.flatMap(client, (model) => model.decideSettled(definition, options))
      })
    })
  )
