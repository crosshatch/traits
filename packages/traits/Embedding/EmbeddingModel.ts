import { Array, Effect, Layer } from "effect"
import { EmbeddingModel } from "effect/ai"

import { DeferredClient, type ModelReference, ProviderClient, type ProviderLayers } from "../Provider/index.ts"

const compatible = Effect.fnUntraced(function* (client: ProviderClient.CompatibleClient, model: string) {
  return yield* client.pipe(
    Effect.map((clientLayer) =>
      Effect.promise(() => import("@effect/ai-openai-compat")).pipe(
        Effect.map(({ OpenAiEmbeddingModel }) => OpenAiEmbeddingModel.layer({ model })),
        Layer.unwrap,
        Layer.provide(clientLayer)
      )
    )
  )
})

const layers = {
  openai: Effect.fn("EmbeddingModel.openai")(function* (model: string) {
    return yield* ProviderClient.openai.pipe(
      Effect.map((client) =>
        Effect.promise(() => import("@effect/ai-openai")).pipe(
          Effect.map(({ OpenAiEmbeddingModel }) => OpenAiEmbeddingModel.layer({ model })),
          Layer.unwrap,
          Layer.provide(client)
        )
      )
    )
  }),
  openrouter: Effect.fn("EmbeddingModel.openrouter")(function* (model: string) {
    return yield* compatible(ProviderClient.openrouterCompatible, model)
  }),
  cloudflare: Effect.fn("EmbeddingModel.cloudflare")(function* (model: string) {
    return yield* compatible(ProviderClient.cloudflareCompatible, model)
  })
} satisfies ProviderLayers<EmbeddingModel.EmbeddingModel>

/** The configured embedding model, through OpenAI's own client or the provider's OpenAI-compatible embeddings endpoint where its client has none. Credentials are validated now and the client is built on the first request, since a cache hit never needs one. */
export const layer = ({ provider, model }: ModelReference) =>
  Layer.effect(
    EmbeddingModel.EmbeddingModel,
    Effect.gen(function* () {
      const modelLayer = yield* layers[provider](model)
      const client = yield* DeferredClient.make(EmbeddingModel.EmbeddingModel, modelLayer)
      return yield* EmbeddingModel.make({
        embedMany: ({ inputs }) =>
          Effect.flatMap(client, (model) => model.embedMany(inputs)).pipe(
            Effect.map(({ embeddings, usage }) => ({
              results: Array.map(embeddings, ({ vector }) => [...vector]),
              usage: { inputTokens: usage.inputTokens }
            }))
          )
      })
    })
  )
