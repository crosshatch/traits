import { CloudflareClient, CloudflareDecisionModel } from "@effect/ai-cloudflare"
import { OpenAiClient, OpenAiDecisionModel } from "@effect/ai-openai"
import { OpenRouterClient, OpenRouterDecisionModel } from "@effect/ai-openrouter"
import { Config, Layer, Schema as S } from "effect"

import { ModelId } from "./ModelId.ts"
import { ModelPrice } from "./PreludeAgentConfiguration.ts"

export * from "./ModelId.ts"

/** What the decision model charges, for --dry to estimate what decision requests cost; LiteLLM's price for the model when omitted. */
const price = ModelPrice.annotateKey({
  description:
    "What the decision model charges, for --dry to estimate what decision requests cost; LiteLLM's price for the model when omitted."
}).pipe(S.optionalKey)

/** The models a workspace checks traits with, kept in version control so reviewers can see which models are used. */
export type ModelConfiguration = typeof ModelConfiguration.Type
export const ModelConfiguration = S.Struct({
  /** A provider and model for trait assessments and subject matching. */
  decision: S.Union([
    S.Struct({ provider: S.Literal("openai"), model: ModelId, price }).annotate({
      description: "An OpenAI model; the API key is read from OPENAI_API_KEY."
    }),
    S.Struct({ provider: S.Literal("openrouter"), model: ModelId, price }).annotate({
      description:
        "An OpenRouter model; the API key is read from OPENROUTER_API_KEY, and OPENROUTER_BASE_URL, when set, sends requests to another service that answers as OpenRouter does."
    }),
    S.Struct({ provider: S.Literal("cloudflare"), model: ModelId, price }).annotate({
      description:
        "A Cloudflare Workers AI model; credentials are read from CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN."
    })
  ])
    .annotate({ description: "A provider and model for trait assessments and subject matching." })
    .pipe(S.toTaggedUnion("provider"))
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
        Layer.provide(
          OpenRouterClient.layerConfig({
            apiKey: Config.Redacted("OPENROUTER_API_KEY"),
            // A service on this machine or its own network that answers as OpenRouter does, such as a local model, is reached through it; the client asks for decisions at alpha/decisions beside the URL's trailing /v1. Being a property of the machine rather than of the workspace, it is read from the environment as the key is. Unset, OpenRouter's own URL, which is also the client's default, is used.
            apiUrl: Config.URL("OPENROUTER_BASE_URL").pipe(
              Config.map((url) => url.href),
              Config.withDefault("https://openrouter.ai/api/v1")
            )
          })
        )
      ),
    cloudflare: ({ model }) =>
      CloudflareDecisionModel.layer({ model }).pipe(Layer.provide(CloudflareClient.layerConfig()))
  })
