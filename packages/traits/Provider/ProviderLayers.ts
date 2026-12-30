import type * as Effect from "effect/Effect"
import type * as HttpClient from "effect/http/HttpClient"
import type * as Layer from "effect/Layer"

import type { CredentialsError } from "./Credentials.ts"
import type { ModelProvider } from "./ModelProvider.ts"

/**
 * How each provider serves one kind of model: calling an entry with a model ID reads the provider's credentials, failing
 * with the ones that are missing, and gives the model's layer, which imports the provider's package when it is built.
 */
export type ProviderLayers<I> = Record<
  ModelProvider,
  (model: string) => Effect.Effect<Layer.Layer<I, never, HttpClient.HttpClient>, CredentialsError>
>
