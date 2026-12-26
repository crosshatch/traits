import type { Effect, Layer } from "effect"
import type { HttpClient } from "effect/http"

import type { CredentialsError } from "./Credentials.ts"
import type { ModelProvider } from "./ModelProvider.ts"

/**
 * How each provider serves one kind of model, in two steps: calling an entry with a model ID reads the provider's
 * credentials, failing with the ones that are missing, and gives the effect that builds the model's layer.
 */
export type ProviderLayers<I> = Record<
  ModelProvider,
  (model: string) => Effect.Effect<Effect.Effect<Layer.Layer<I, never, HttpClient.HttpClient>>, CredentialsError>
>
