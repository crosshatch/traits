import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Redacted from "effect/Redacted"

import * as Credentials from "./Credentials.ts"

export type ApiKey = Redacted.Redacted

/** How OpenAI is reached: the key alone, since its clients default to its own API. */
export const openai = Credentials.read(Credentials.variables.openai)

/** How OpenRouter is reached, with its OpenAI-compatible API. */
export const openrouter = Credentials.read(Credentials.variables.openrouter).pipe(
  Effect.map(({ apiKey }) => ({ apiKey, apiUrl: "https://openrouter.ai/api/v1" }))
)

/** How Cloudflare is reached, with its OpenAI-compatible API, through the AI Gateway named by `CLOUDFLARE_AI_GATEWAY_ID` when it is set. */
export const cloudflare = Effect.gen(function* () {
  const { apiKey, accountId } = yield* Credentials.read(Credentials.variables.cloudflare)
  const account = Redacted.value(accountId)
  return yield* Effect.option(Config.NonEmptyString("CLOUDFLARE_AI_GATEWAY_ID")).pipe(
    Effect.map((gatewayId) => ({
      apiKey,
      accountId: account,
      gatewayId: Option.getOrUndefined(gatewayId),
      apiUrl: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`
    }))
  )
})
