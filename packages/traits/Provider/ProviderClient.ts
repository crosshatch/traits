import { Effect } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"

import * as Endpoint from "./Endpoint.ts"

const compatible = (options: {
  readonly apiKey: Endpoint.ApiKey
  readonly apiUrl: string
  readonly transformClient?: ((client: HttpClient.HttpClient) => HttpClient.HttpClient) | undefined
}) =>
  Effect.map(
    Effect.promise(() => import("@effect/ai-openai-compat")),
    ({ OpenAiClient }) => OpenAiClient.layer(options)
  )

/**
 * Each provider's client layer in two steps: yielding one reads the credentials, failing with the ones that are missing,
 * and gives an effect that imports the provider's package and builds the layer. A run answered from what is saved never
 * takes the second step, so the package is never loaded.
 */
export const openai = Effect.map(Endpoint.openai, (options) =>
  Effect.map(
    Effect.promise(() => import("@effect/ai-openai")),
    ({ OpenAiClient }) => OpenAiClient.layer(options)
  )
)

export const openrouter = Effect.map(Endpoint.openrouter, ({ apiKey }) =>
  Effect.map(
    Effect.promise(() => import("@effect/ai-openrouter")),
    ({ OpenRouterClient }) => OpenRouterClient.layer({ apiKey })
  )
)

export const cloudflare = Effect.map(Endpoint.cloudflare, ({ apiKey, accountId, gatewayId }) =>
  Effect.map(
    Effect.promise(() => import("@effect/ai-cloudflare")),
    ({ CloudflareClient }) => CloudflareClient.layer({ apiKey, accountId, gatewayId })
  )
)

/** The names of the client layers that reach a provider through its OpenAI-compatible API. */
export type CompatibleClientName = "openrouterCompatible" | "cloudflareCompatible"

/** OpenRouter through its OpenAI-compatible API, for what its own client does not offer. */
export const openrouterCompatible = Effect.map(Endpoint.openrouter, compatible)

/** Cloudflare through its OpenAI-compatible API, for what its own client does not offer. */
export const cloudflareCompatible = Effect.map(Endpoint.cloudflare, ({ apiKey, apiUrl, gatewayId }) =>
  compatible({
    apiKey,
    apiUrl,
    transformClient:
      gatewayId === undefined
        ? undefined
        : HttpClient.mapRequest(HttpClientRequest.setHeader("cf-aig-gateway-id", gatewayId))
  })
)
