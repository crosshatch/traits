import { Config, Effect, Option, Redacted } from "effect"

import * as Credentials from "./Credentials.ts"

export type ApiKey = Redacted.Redacted

/** How OpenAI is reached: the key alone, since its clients default to its own API. */
export const openai = Effect.gen(function* () {
  const { apiKey } = yield* Credentials.read(Credentials.variables.openai)
  return { apiKey: Redacted.make(apiKey) }
})

/** How OpenRouter is reached, with its OpenAI-compatible API. */
export const openrouter = Effect.gen(function* () {
  const { apiKey } = yield* Credentials.read(Credentials.variables.openrouter)
  return { apiKey: Redacted.make(apiKey), apiUrl: "https://openrouter.ai/api/v1" }
})

/** How Cloudflare is reached, with its OpenAI-compatible API, through the AI Gateway named by `CLOUDFLARE_AI_GATEWAY_ID` when it is set. */
export const cloudflare = Effect.gen(function* () {
  const { apiKey, accountId } = yield* Credentials.read(Credentials.variables.cloudflare)
  const gatewayId = yield* Effect.option(Config.NonEmptyString("CLOUDFLARE_AI_GATEWAY_ID"))
  return {
    apiKey: Redacted.make(apiKey),
    accountId,
    gatewayId: Option.getOrUndefined(gatewayId),
    apiUrl: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`
  }
})
