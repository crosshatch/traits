import { Effect, Layer } from "effect"
import { DecisionModel } from "effect/ai"

import {
  DeferredClient,
  type ModelProvider,
  type ModelReference,
  ProviderClient,
  type ProviderLayers
} from "../Provider/index.ts"

declare module "effect/ai/DecisionModel" {
  export interface DecideResponseMetadata {
    /** What the provider charged for the request in USD, when it reports one. */
    readonly cost?: number
  }
}

const layers = {
  openai: Effect.fn("DecisionModel.openai")(function* (model: string) {
    return yield* ProviderClient.openai.pipe(
      Effect.map((client) =>
        Effect.promise(() => import("@effect/ai-openai")).pipe(
          Effect.map(({ OpenAiDecisionModel }) => OpenAiDecisionModel.layer({ model })),
          Layer.unwrap,
          Layer.provide(client)
        )
      )
    )
  }),
  openrouter: Effect.fn("DecisionModel.openrouter")(function* (model: string) {
    return yield* ProviderClient.openrouter.pipe(
      Effect.map((client) =>
        Effect.promise(() => import("@effect/ai-openrouter")).pipe(
          Effect.map(({ OpenRouterDecisionModel }) => OpenRouterDecisionModel.layer({ model })),
          Layer.unwrap,
          Layer.provide(client)
        )
      )
    )
  }),
  cloudflare: Effect.fn("DecisionModel.cloudflare")(function* (model: string) {
    return yield* ProviderClient.cloudflare.pipe(
      Effect.map((client) =>
        Effect.promise(() => import("@effect/ai-cloudflare")).pipe(
          Effect.map(({ CloudflareDecisionModel }) => CloudflareDecisionModel.layer({ model })),
          Layer.unwrap,
          Layer.provide(client)
        )
      )
    )
  })
} satisfies ProviderLayers<DecisionModel.DecisionModel>

const costs = {
  openai: () => undefined,
  openrouter: (metadata) => metadata.openrouter?.cost,
  cloudflare: () => undefined
} satisfies Record<ModelProvider, (metadata: DecisionModel.DecideResponseMetadata) => number | undefined>

/** The decision model, with its credentials validated now, its client built on the first request, and the cost its provider reports under `metadata.cost`. */
export const layer = ({ provider, model }: ModelReference) =>
  Layer.effect(
    DecisionModel.DecisionModel,
    Effect.gen(function* () {
      const modelLayer = yield* layers[provider](model)
      const client = yield* DeferredClient.make(DecisionModel.DecisionModel, modelLayer)
      const withCost = <R extends { readonly metadata: DecisionModel.DecideResponseMetadata }>(response: R): R => {
        const cost = costs[provider](response.metadata)
        return cost === undefined ? response : { ...response, metadata: { ...response.metadata, cost } }
      }
      return DecisionModel.DecisionModel.of({
        [DecisionModel.TypeId]: DecisionModel.TypeId,
        decide: (definition, options) =>
          Effect.flatMap(client, (model) => Effect.map(model.decide(definition, options), withCost)),
        decideSettled: (definition, options) =>
          Effect.flatMap(client, (model) => Effect.map(model.decideSettled(definition, options), withCost))
      })
    })
  )
