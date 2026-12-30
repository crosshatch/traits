import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import type * as HttpClient from "effect/http/HttpClient"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"

/**
 * A provider's client, imported and built the first time it is needed and kept from then on. Credentials are validated
 * up front, but a run answered from what is saved never needs a client, so its provider package is never loaded.
 */
export const make = Effect.fn("Provider.DeferredClient.make")(function* <I, S>(
  tag: Context.Key<I, S>,
  layer: Layer.Layer<I, never, HttpClient.HttpClient>
) {
  const context = yield* Effect.context<Scope.Scope | HttpClient.HttpClient>()
  return yield* Layer.build(layer).pipe(Effect.map(Context.get(tag)), Effect.provide(context), Effect.cached)
})
