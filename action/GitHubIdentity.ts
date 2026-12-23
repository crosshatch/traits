import { Config, Effect, Layer, pipe, Schema as S } from "effect"
import { FetchHttpClient, HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http"

const Token = S.Struct({ value: S.NonEmptyString })

/** Apply the identity only to the store's HTTP transport, never to the model or telemetry clients. */
export const layer = (origin: string) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const url = yield* Config.NonEmptyString("ACTIONS_ID_TOKEN_REQUEST_URL")
      const bearer = yield* Config.NonEmptyString("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
      const client = yield* HttpClient.HttpClient
      const identity = HttpClientRequest.get(url).pipe(
        HttpClientRequest.setUrlParam("audience", origin),
        HttpClientRequest.bearerToken(bearer),
        client.execute,
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Token)),
        Effect.timeout("15 seconds"),
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" })
      )
      const token = yield* Effect.cachedWithTTL(identity, "3 minutes")
      return client.pipe(
        HttpClient.mapRequestEffect((request) =>
          token.pipe(
            Effect.mapBoth({
              onSuccess: ({ value }) => pipe(request, HttpClientRequest.bearerToken(value)),
              onFailure: () =>
                new HttpClientError.HttpClientError({
                  reason: new HttpClientError.TransportError({
                    request,
                    description: "GitHub OIDC failed. Grant the job id-token: write."
                  })
                })
            })
          )
        ),
        HttpClient.transformResponse(Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }))
      )
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
