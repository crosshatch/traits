import * as Effect from "effect/Effect"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"

/** Answers every request with the response given, in place of the network. */
export const layer = (response: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => Effect.sync(() => HttpClientResponse.fromWeb(request, response())))
  )

/** Answers as npm does when the version given is the latest. */
export const layerLatest = (version: string) => layer(() => Response.json({ version }))
