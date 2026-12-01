import { CloudflareClient, CloudflareDecisionModel } from "@effect/ai-cloudflare"
import { OpenAiClient, OpenAiDecisionModel, OpenAiEmbeddingModel } from "@effect/ai-openai"
import { OpenRouterClient, OpenRouterDecisionModel } from "@effect/ai-openrouter"
import { Config, Layer, Schema as S } from "effect"

import { ModelId } from "./ModelId.ts"

export * from "./ModelId.ts"

/** The cosine similarity, from -1 to 1, of the embeddings of a subject and what is checked, below which the subject is found not to apply without asking. It differs from one embedding model to another, so it is found for the model with traits whose answers are known. */
const Similarity = S.Finite.check(S.isBetween({ minimum: -1, maximum: 1 })).annotate({
  description:
    "The cosine similarity, from -1 to 1, of the embeddings of a subject and what is checked, below which the subject is found not to apply without asking. It differs from one embedding model to another, so it is found for the model with traits whose answers are known."
})

/** The models a workspace checks traits with, kept in version control so reviewers can see which models are used. */
export type ModelConfiguration = typeof ModelConfiguration.Type
export const ModelConfiguration = S.Struct({
  /** A provider and model for trait assessments and subject matching. */
  decision: S.Union([
    S.Struct({ provider: S.Literal("openai"), model: ModelId }).annotate({
      description: "An OpenAI model; the API key is read from OPENAI_API_KEY."
    }),
    S.Struct({ provider: S.Literal("openrouter"), model: ModelId }).annotate({
      description: "An OpenRouter model; the API key is read from OPENROUTER_API_KEY."
    }),
    S.Struct({ provider: S.Literal("cloudflare"), model: ModelId }).annotate({
      description:
        "A Cloudflare Workers AI model; credentials are read from CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN."
    })
  ])
    .annotate({ description: "A provider and model for trait assessments and subject matching." })
    .pipe(S.toTaggedUnion("provider")),
  /** A provider and model whose embeddings gate subject questions: a subject less alike what is checked than similarity is found not to apply without asking the decision model; every subject question is asked when omitted. */
  embedding: S.Union([
    S.Struct({ provider: S.Literal("openai"), model: ModelId, similarity: Similarity }).annotate({
      description: "An OpenAI embedding model; the API key is read from OPENAI_API_KEY."
    }),
    S.Struct({ provider: S.Literal("openrouter"), model: ModelId, similarity: Similarity }).annotate({
      description: "An OpenRouter embedding model; the API key is read from OPENROUTER_API_KEY."
    }),
    S.Struct({
      provider: S.Literal("openai-compatible"),
      /** The URL the server's OpenAI-compatible API is at, such as http://127.0.0.1:11434/v1 for Ollama. */
      url: S.URLFromString.annotateKey({
        description: "The URL the server's OpenAI-compatible API is at, such as http://127.0.0.1:11434/v1 for Ollama."
      }),
      model: ModelId,
      similarity: Similarity
    }).annotate({
      description:
        "An embedding model served with an OpenAI-compatible API and no API key, such as a local Ollama model. A dry run embeds with it only when it is on this machine."
    })
  ])
    .annotateKey({
      description:
        "A provider and model whose embeddings gate subject questions: a subject less alike what is checked than similarity is found not to apply without asking the decision model; every subject question is asked when omitted."
    })
    .pipe(S.toTaggedUnion("provider"), S.optionalKey)
}).annotate({
  description:
    "The models a workspace checks traits with, kept in version control so reviewers can see which models are used."
})

/** The decision model service for the selected provider; its credentials are read from the active ConfigProvider. */
export const layerDecision = (decision: ModelConfiguration["decision"]) =>
  ModelConfiguration.fields.decision.match(decision, {
    openai: ({ model }) =>
      OpenAiDecisionModel.layer({ model }).pipe(
        Layer.provide(OpenAiClient.layerConfig({ apiKey: Config.Redacted("OPENAI_API_KEY") }))
      ),
    openrouter: ({ model }) =>
      OpenRouterDecisionModel.layer({ model }).pipe(
        Layer.provide(OpenRouterClient.layerConfig({ apiKey: Config.Redacted("OPENROUTER_API_KEY") }))
      ),
    cloudflare: ({ model }) =>
      CloudflareDecisionModel.layer({ model }).pipe(Layer.provide(CloudflareClient.layerConfig()))
  })

/** The embedding model service for the selected provider; its credentials are read from the active ConfigProvider. */
export const layerEmbedding = (embedding: NonNullable<ModelConfiguration["embedding"]>) =>
  ModelConfiguration.fields.embedding.schema.match(embedding, {
    openai: ({ model }) =>
      OpenAiEmbeddingModel.layer({ model }).pipe(
        Layer.provide(OpenAiClient.layerConfig({ apiKey: Config.Redacted("OPENAI_API_KEY") }))
      ),
    // OpenRouter serves embeddings with OpenAI's API.
    openrouter: ({ model }) =>
      OpenAiEmbeddingModel.layer({ model }).pipe(
        Layer.provide(
          OpenAiClient.layerConfig({
            apiKey: Config.Redacted("OPENROUTER_API_KEY"),
            apiUrl: Config.succeed("https://openrouter.ai/api/v1")
          })
        )
      ),
    "openai-compatible": ({ model, url }) =>
      OpenAiEmbeddingModel.layer({ model }).pipe(Layer.provide(OpenAiClient.layer({ apiUrl: url.href })))
  })

/** Whether the embedding model runs on this machine, which a dry run may use since it costs nothing. */
export const isLocal = (embedding: NonNullable<ModelConfiguration["embedding"]>) =>
  embedding.provider === "openai-compatible" && ["localhost", "127.0.0.1", "[::1]"].includes(embedding.url.hostname)
