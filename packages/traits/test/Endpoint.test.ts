import { assert, describe, it } from "@effect/vitest"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Redacted from "effect/Redacted"
import * as Result from "effect/Result"

import * as Endpoint from "../Provider/Endpoint.ts"
import { ProviderClient } from "../Provider/index.ts"

const withEnv = (env: Record<string, string>) =>
  Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env }))

describe("provider endpoints", () => {
  it.effect("reaches Cloudflare through the gateway when one is named", () =>
    Effect.gen(function* () {
      const env = { CLOUDFLARE_ACCOUNT_ID: "account", CLOUDFLARE_API_TOKEN: "token" }
      const direct = yield* Endpoint.cloudflare.pipe(withEnv(env))
      assert.strictEqual(Redacted.value(direct.apiKey), "token")
      assert.strictEqual(direct.apiUrl, "https://api.cloudflare.com/client/v4/accounts/account/ai/v1")
      assert.isUndefined(direct.gatewayId)
      const routed = yield* Endpoint.cloudflare.pipe(withEnv({ ...env, CLOUDFLARE_AI_GATEWAY_ID: "gateway" }))
      assert.strictEqual(routed.gatewayId, "gateway")
    })
  )

  it.effect("names the variables a provider's credentials lack before any client is built", () =>
    Effect.gen(function* () {
      const result = yield* ProviderClient.openrouterCompatible.pipe(withEnv({}), Effect.result)
      assert(Result.isFailure(result))
      assert.deepEqual(result.failure.variables, ["OPENROUTER_API_KEY"])
    })
  )
})
