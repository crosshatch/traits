import type * as OpenAiClient from "@effect/ai-openai-compat/OpenAiClient"
import * as Effect from "effect/Effect"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Layer from "effect/Layer"

import type { CredentialsError } from "./Credentials.ts"
import * as Endpoint from "./Endpoint.ts"

const compatible = (options: {
  readonly apiKey: Endpoint.ApiKey
  readonly apiUrl: string
  readonly transformClient?: ((client: HttpClient.HttpClient) => HttpClient.HttpClient) | undefined
}) =>
  Effect.promise(() => import("@effect/ai-openai-compat")).pipe(
    Effect.map((module) => module.OpenAiClient.layer(options)),
    Layer.unwrap
  )

/**
 * Each provider's client layer: yielding one reads the credentials, failing with the ones that are missing, and gives a
 * layer that imports the provider's package when it is built. A run answered from what is saved never builds it, so the
 * package is never loaded.
 */
export const openai = Effect.map(Endpoint.openai, (options) =>
  Effect.promise(() => import("@effect/ai-openai")).pipe(
    Effect.map((module) => module.OpenAiClient.layer(options)),
    Layer.unwrap
  )
)

export const openrouter = Effect.map(Endpoint.openrouter, ({ apiKey }) =>
  Effect.promise(() => import("@effect/ai-openrouter")).pipe(
    Effect.map((module) => module.OpenRouterClient.layer({ apiKey })),
    Layer.unwrap
  )
)

export const cloudflare = Effect.map(Endpoint.cloudflare, ({ apiKey, accountId, gatewayId }) =>
  Effect.promise(() => import("@effect/ai-cloudflare")).pipe(
    Effect.map((module) => module.CloudflareClient.layer({ apiKey, accountId, gatewayId })),
    Layer.unwrap
  )
)

/** A provider's client layer through its OpenAI-compatible API, given once the provider's credentials are read. */
export type CompatibleClient = Effect.Effect<
  Layer.Layer<OpenAiClient.OpenAiClient, never, HttpClient.HttpClient>,
  CredentialsError
>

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
