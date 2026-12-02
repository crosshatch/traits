import { NodeServices } from "@effect/platform-node"
import { expect, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Option, Path, Ref } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { TestClock } from "effect/testing"

import * as LocalPrices from "../local/LocalPrices.ts"
import type { ModelPrice } from "../local/TraitsConfig/PreludeAgentConfiguration.ts"
import { localPaths } from "./_localWorkspace.ts"

/** Part of LiteLLM's table: a model of OpenAI's own API, the same model as a reseller prices it, and an entry with no prices. */
const table = {
  sample_spec: { input_cost_per_token: "the price of an input token" },
  "openai/gpt-test": {
    input_cost_per_token: 0.000002,
    output_cost_per_token: 0.00001,
    cache_read_input_token_cost: 0.0000005,
    litellm_provider: "openai"
  },
  "reseller/gpt-test": { input_cost_per_token: 0.000003, output_cost_per_token: 0.00002 }
}

/** An HTTP client that answers from the table, or fails, at each URL, and the URLs it was asked for. */
const github = Effect.fnUntraced(function* (answers: { readonly raw: boolean; readonly api: boolean }) {
  const requests = yield* Ref.make<ReadonlyArray<string>>([])
  const client = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(requests, Array.append(url.href)).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            (url.href === LocalPrices.pricesUrl ? answers.raw : answers.api)
              ? Response.json(table)
              : new Response(null, { status: 503 })
          )
        )
      )
    )
  )
  return { client, requests: Ref.get(requests) }
})

/** Prices kept in a new workspace's traits/.cache. */
const workspace = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
  return localPaths(path.join(root, "traits"))
})

const gptTest = { input: 2, output: 10, cacheRead: 0.5 }

/** Checks the price the prices give for the model, and how many times the table had been fetched by then. */
const expectPrice = Effect.fnUntraced(function* (
  prices: Effect.Success<typeof LocalPrices.make>,
  requests: Effect.Effect<ReadonlyArray<string>>,
  model: string,
  expected: Option.Option<ModelPrice>,
  fetched: number
) {
  const price = yield* prices.priceOf(model)
  const asked = yield* requests
  expect(price).toEqual(expected)
  expect(asked.length).toBe(fetched)
})

layer(NodeServices.layer)((it) => {
  it.effect(
    "keeps LiteLLM's prices for a day, and fetches them sooner, once a minute, for a model they do not list",
    () =>
      Effect.gen(function* () {
        const paths = yield* workspace
        const { client, requests } = yield* github({ raw: true, api: true })
        const prices = yield* LocalPrices.make.pipe(Effect.provide([paths, client]))
        // A model named without its provider is priced as its maker prices it.
        yield* expectPrice(prices, requests, "GPT-Test", Option.some(gptTest), 1)
        yield* expectPrice(prices, requests, "reseller/gpt-test", Option.some({ input: 3, output: 20 }), 1)
        yield* expectPrice(prices, requests, "gpt-unlisted", Option.none(), 1)
        yield* TestClock.adjust("2 minutes")
        yield* expectPrice(prices, requests, "gpt-unlisted", Option.none(), 2)
        yield* expectPrice(prices, requests, "gpt-unlisted", Option.none(), 2)
        yield* TestClock.adjust("25 hours")
        yield* expectPrice(prices, requests, "gpt-test", Option.some(gptTest), 3)
      })
  )

  it.effect(
    "fetches the table through GitHub's API when the raw file fails, and uses the copy kept when both fail",
    () =>
      Effect.gen(function* () {
        const paths = yield* workspace
        const raw = yield* github({ raw: false, api: true })
        const fetched = yield* LocalPrices.make.pipe(Effect.provide([paths, raw.client]))
        yield* expectPrice(fetched, raw.requests, "gpt-test", Option.some(gptTest), 2)
        const asked = yield* raw.requests
        expect(asked).toEqual([LocalPrices.pricesUrl, LocalPrices.pricesApiUrl])

        yield* TestClock.adjust("25 hours")
        const down = yield* github({ raw: false, api: false })
        const kept = yield* LocalPrices.make.pipe(Effect.provide([paths, down.client]))
        yield* expectPrice(kept, down.requests, "gpt-test", Option.some(gptTest), 2)
      })
  )
})
