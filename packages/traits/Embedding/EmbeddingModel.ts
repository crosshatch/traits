import { Array, Effect, Layer } from "effect"
import { EmbeddingModel } from "effect/ai"

import { DeferredClient, type ModelReference, ProviderClient, type ProviderLayers } from "../Provider/index.ts"

const compatible = Effect.fnUntraced(function* (
  client: (typeof ProviderClient)[ProviderClient.CompatibleClientName],
  model: string
) {
  const loadClient = yield* client
  return Effect.gen(function* () {
    const { OpenAiEmbeddingModel } = yield* Effect.promise(() => import("@effect/ai-openai-compat"))
    const clientLayer = yield* loadClient
    return OpenAiEmbeddingModel.layer({ model }).pipe(Layer.provide(clientLayer))
  })
})

const layers = {
  openai: Effect.fn("EmbeddingModel.openai")(function* (model: string) {
    const client = yield* ProviderClient.openai
    return Effect.gen(function* () {
      const { OpenAiEmbeddingModel } = yield* Effect.promise(() => import("@effect/ai-openai"))
      const clientLayer = yield* client
      return OpenAiEmbeddingModel.layer({ model }).pipe(Layer.provide(clientLayer))
    })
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
      const load = yield* layers[provider](model)
      const client = yield* DeferredClient.make(EmbeddingModel.EmbeddingModel, load)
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
