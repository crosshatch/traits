import { Context, Effect, Layer, type Scope } from "effect"
import type { HttpClient } from "effect/http"

/**
 * A provider's client, imported and built the first time it is needed and kept from then on. Credentials are validated
 * up front, but a run answered from what is saved never needs a client, so its provider package is never loaded.
 */
export const deferredClient = Effect.fn("Provider.deferredClient")(function* <I, S>(
  tag: Context.Key<I, S>,
  load: Effect.Effect<Layer.Layer<I, never, HttpClient.HttpClient>>
) {
  const context = yield* Effect.context<Scope.Scope | HttpClient.HttpClient>()
  return yield* load.pipe(
    Effect.flatMap(Layer.build),
    Effect.map(Context.get(tag)),
    Effect.provide(context),
    Effect.cached
  )
})
