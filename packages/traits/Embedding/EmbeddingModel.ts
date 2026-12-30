import * as EmbeddingModel from "effect/ai/EmbeddingModel"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

import { DeferredClient, type ModelReference, ProviderClient, type ProviderLayers } from "../Provider/index.ts"

const compatible = (client: ProviderClient.CompatibleClient, model: string) =>
  client.pipe(
    Effect.map((clientLayer) =>
      Effect.promise(() => import("@effect/ai-openai-compat")).pipe(
        Effect.map((module) => module.OpenAiEmbeddingModel.layer({ model })),
        Layer.unwrap,
        Layer.provide(clientLayer)
      )
    )
  )

const layers = {
  openai: Effect.fn("EmbeddingModel.openai")((model: string) =>
    ProviderClient.openai.pipe(
      Effect.map((client) =>
        Effect.promise(() => import("@effect/ai-openai")).pipe(
          Effect.map((module) => module.OpenAiEmbeddingModel.layer({ model })),
          Layer.unwrap,
          Layer.provide(client)
        )
      )
    )
  ),
  openrouter: Effect.fn("EmbeddingModel.openrouter")((model: string) =>
    compatible(ProviderClient.openrouterCompatible, model)
  ),
  cloudflare: Effect.fn("EmbeddingModel.cloudflare")((model: string) =>
    compatible(ProviderClient.cloudflareCompatible, model)
  )
} satisfies ProviderLayers<EmbeddingModel.EmbeddingModel>

/** The configured embedding model, through OpenAI's own client or the provider's OpenAI-compatible embeddings endpoint where its client has none. Credentials are validated now and the client is built on the first request, since a cache hit never needs one. */
export const layer = (reference: ModelReference) =>
  Layer.effect(
    EmbeddingModel.EmbeddingModel,
    Effect.gen(function* () {
      const modelLayer = yield* layers[reference.provider](reference.model)
      const client = yield* DeferredClient.make(EmbeddingModel.EmbeddingModel, modelLayer)
      return yield* EmbeddingModel.make({
        embedMany: (request) =>
          Effect.flatMap(client, (model) => model.embedMany(request.inputs)).pipe(
            Effect.map((response) => ({
              results: Array.map(response.embeddings, (embedding) => [...embedding.vector]),
              usage: { inputTokens: response.usage.inputTokens }
            }))
          )
      })
    })
  )
