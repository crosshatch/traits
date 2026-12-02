import { expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, Layer, Ref, Schema as S } from "effect"
import { Decision, DecisionModel } from "effect/ai"
import { HttpClient, HttpClientResponse } from "effect/http"

import * as ModelConfiguration from "../local/TraitsConfig/ModelConfiguration.ts"
import { fromResponse } from "../TraitRun/Usage.ts"

/** Asks an OpenRouter model one question through an HTTP client that records where each request was sent and answers with the given usage, so nothing reaches the network. */
const ask = Effect.fnUntraced(function* (env: Record<string, string>, usage: object) {
  const sent = yield* Ref.make<ReadonlyArray<string>>([])
  const client = HttpClient.make((request, url) =>
    Ref.update(sent, (urls) => [...urls, `${request.method} ${url.href}`]).pipe(
      Effect.as(
        HttpClientResponse.fromWeb(
          request,
          Response.json({ model: "local/d3", answers: { holds: { type: "noul", noul: 0.75 } }, usage })
        )
      )
    )
  )
  const response = yield* DecisionModel.decideSettled(
    Decision.make({
      input: S.Struct({ task: S.String }),
      decisions: { holds: Decision.probability({ instructions: "The task is done." }) }
    }),
    { input: { task: "Check." } }
  ).pipe(
    Effect.provide(
      ModelConfiguration.layerDecision({ provider: "openrouter", model: "local/d3" }).pipe(
        Layer.provide([
          Layer.succeed(HttpClient.HttpClient, client),
          ConfigProvider.layer(ConfigProvider.fromEnv({ env: { OPENROUTER_API_KEY: "key", ...env } }))
        ])
      )
    )
  )
  return { sent: yield* Ref.get(sent), response }
})

it.effect("asks OpenRouter for decisions, or the service OPENROUTER_BASE_URL names when it is set", () =>
  Effect.gen(function* () {
    const usage = { input_tokens: 10, output_tokens: 0, cost: 0.01 }
    const cases: ReadonlyArray<readonly [Record<string, string>, string]> = [
      [{}, "POST https://openrouter.ai/api/alpha/decisions"],
      [{ OPENROUTER_BASE_URL: "http://127.0.0.1:11458/v1" }, "POST http://127.0.0.1:11458/alpha/decisions"],
      [{ OPENROUTER_BASE_URL: "http://127.0.0.1:11458" }, "POST http://127.0.0.1:11458/alpha/decisions"]
    ]
    for (const [env, expected] of cases) {
      const { sent } = yield* ask(env, usage)
      expect(sent).toEqual([expected])
    }

    const invalid = yield* Effect.flip(ask({ OPENROUTER_BASE_URL: "not a url" }, usage))
    expect(invalid._tag).toBe("ConfigError")
  })
)

it.effect("counts a service that reports no cost as unpriced, and one that reports a cost of 0 as free", () =>
  Effect.gen(function* () {
    const env = { OPENROUTER_BASE_URL: "http://127.0.0.1:11458/v1" }
    const unpriced = yield* ask(env, { input_tokens: 10, output_tokens: 0 })
    expect(unpriced.response.outcomes["holds"]).toMatchObject({ _tag: "Success" })
    expect(fromResponse(unpriced.response).cost).toBeUndefined()

    const free = yield* ask(env, { input_tokens: 10, output_tokens: 0, cost: 0 })
    expect(fromResponse(free.response).cost).toBe(0)
  })
)
