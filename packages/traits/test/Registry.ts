import { Effect, Layer } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

/** Answers every request with the response given, in place of the network. */
export const layer = (response: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => Effect.sync(() => HttpClientResponse.fromWeb(request, response())))
  )

/** Answers as npm does when the version given is the latest. */
export const layerLatest = (version: string) => layer(() => Response.json({ version }))
