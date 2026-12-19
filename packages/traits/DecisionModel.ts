import { CloudflareClient, CloudflareDecisionModel } from "@effect/ai-cloudflare"
import { OpenAiClient, OpenAiDecisionModel } from "@effect/ai-openai"
import { OpenRouterClient, OpenRouterDecisionModel } from "@effect/ai-openrouter"
import { Array, Config, Effect, Layer, Option, Record, Redacted, Schema as S } from "effect"

import type { ModelConfig } from "./TraitsConfig/index.ts"

/** The environment lacks variables that the provider's credentials are read from. */
export class CredentialsError extends S.TaggedError<CredentialsError>()("CredentialsError", {
  variables: S.Array(S.String).annotateKey({ description: "The variables that are unset or empty." })
}) {
  override get message() {
    return `These environment variables are not set: ${Array.join(this.variables, ", ")}.`
  }
}

const credentials: <K extends string>(names: Record<K, string>) => Effect.Effect<Record<K, string>, CredentialsError> =
  Effect.fnUntraced(function* (names: Record<string, string>) {
    const found = yield* Effect.all(
      Record.map(names, (name) =>
        Config.NonEmptyString(name).pipe(
          Effect.mapError(() => name),
          Effect.result
        )
      ),
      { concurrency: "unbounded" }
    )
    const variables = Record.values(Record.getFailures(found))
    if (Array.isReadonlyArrayNonEmpty(variables)) {
      return yield* CredentialsError.make({ variables })
    }
    return Record.getSuccesses(found)
  })

/** The environment variables each provider's credentials are read from. */
export const variables = {
  openai: { apiKey: "OPENAI_API_KEY" },
  openrouter: { apiKey: "OPENROUTER_API_KEY" },
  cloudflare: { accountId: "CLOUDFLARE_ACCOUNT_ID", apiKey: "CLOUDFLARE_API_TOKEN" }
} satisfies Record<ModelConfig["decision"]["provider"], Record<string, string>>

const gatewayId = Effect.option(Config.NonEmptyString("CLOUDFLARE_AI_GATEWAY_ID"))

const layers = {
  openai: (model: string) =>
    credentials(variables.openai).pipe(
      Effect.map(({ apiKey }) =>
        OpenAiDecisionModel.layer({ model }).pipe(Layer.provide(OpenAiClient.layer({ apiKey: Redacted.make(apiKey) })))
      ),
      Layer.unwrap
    ),
  openrouter: (model: string) =>
    credentials(variables.openrouter).pipe(
      Effect.map(({ apiKey }) =>
        OpenRouterDecisionModel.layer({ model }).pipe(
          Layer.provide(OpenRouterClient.layer({ apiKey: Redacted.make(apiKey) }))
        )
      ),
      Layer.unwrap
    ),
  cloudflare: (model: string) =>
    Effect.all([credentials(variables.cloudflare), gatewayId], { concurrency: "unbounded" }).pipe(
      Effect.map(([{ accountId, apiKey }, gatewayId]) =>
        CloudflareDecisionModel.layer({ model }).pipe(
          Layer.provide(
            CloudflareClient.layer({
              accountId,
              apiKey: Redacted.make(apiKey),
              gatewayId: Option.getOrUndefined(gatewayId)
            })
          )
        )
      ),
      Layer.unwrap
    )
} satisfies Record<ModelConfig["decision"]["provider"], unknown>

/** Provides the decision model the configuration names, with its provider's credentials read from the environment. */
export const layer = ({ provider, model }: ModelConfig["decision"]) => layers[provider](model)
