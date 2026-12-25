import { Array, Config, Context, Effect, Layer, Option, Record, Redacted, Schema as S, type Scope } from "effect"
import { DecisionModel } from "effect/ai"
import type { HttpClient } from "effect/http"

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
      Record.map(names, (name) => Effect.result(Config.NonEmptyString(name))),
      { concurrency: "unbounded" }
    )
    const variables = Array.map(Record.keys(Record.getFailures(found)), (key) => names[key]!)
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

// Validate credentials during preflight. A cache hit never needs a provider client.
const deferred = Effect.fn("DecisionModel.deferred")(function* (
  load: Effect.Effect<Layer.Layer<DecisionModel.DecisionModel, never, HttpClient.HttpClient>>
) {
  const context = yield* Effect.context<Scope.Scope | HttpClient.HttpClient>()
  const client = yield* load.pipe(
    Effect.flatMap(Layer.build),
    Effect.map(Context.get(DecisionModel.DecisionModel)),
    Effect.provide(context),
    Effect.cached
  )
  return DecisionModel.DecisionModel.of({
    [DecisionModel.TypeId]: DecisionModel.TypeId,
    decide: (definition, options) => Effect.flatMap(client, (model) => model.decide(definition, options)),
    decideSettled: (definition, options) => Effect.flatMap(client, (model) => model.decideSettled(definition, options))
  })
})

const layers = {
  openai: Effect.fn("DecisionModel.openai")(function* (model: string) {
    const { apiKey } = yield* credentials(variables.openai)
    return yield* deferred(
      Effect.gen(function* () {
        const { OpenAiClient, OpenAiDecisionModel } = yield* Effect.promise(() => import("@effect/ai-openai"))
        return OpenAiDecisionModel.layer({ model }).pipe(
          Layer.provide(OpenAiClient.layer({ apiKey: Redacted.make(apiKey) }))
        )
      })
    )
  }),
  openrouter: Effect.fn("DecisionModel.openrouter")(function* (model: string) {
    const { apiKey } = yield* credentials(variables.openrouter)
    return yield* deferred(
      Effect.gen(function* () {
        const { OpenRouterClient, OpenRouterDecisionModel } = yield* Effect.promise(
          () => import("@effect/ai-openrouter")
        )
        return OpenRouterDecisionModel.layer({ model }).pipe(
          Layer.provide(OpenRouterClient.layer({ apiKey: Redacted.make(apiKey) }))
        )
      })
    )
  }),
  cloudflare: Effect.fn("DecisionModel.cloudflare")(function* (model: string) {
    const { apiKey, accountId } = yield* credentials(variables.cloudflare)
    const gateway = yield* gatewayId
    return yield* deferred(
      Effect.gen(function* () {
        const { CloudflareClient, CloudflareDecisionModel } = yield* Effect.promise(
          () => import("@effect/ai-cloudflare")
        )
        return CloudflareDecisionModel.layer({ model }).pipe(
          Layer.provide(
            CloudflareClient.layer({
              apiKey: Redacted.make(apiKey),
              accountId,
              gatewayId: Option.getOrUndefined(gateway)
            })
          )
        )
      })
    )
  })
} satisfies Record<ModelConfig["decision"]["provider"], unknown>

export const layer = ({ provider, model }: ModelConfig["decision"]) =>
  Layer.effect(DecisionModel.DecisionModel, layers[provider](model))
