import {
  Array,
  Clock,
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  pipe,
  Record,
  Ref,
  Schema as S,
  Semaphore,
  String
} from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

import PackageJson from "../package.json" with { type: "json" }
import * as LocalDecisionCache from "./LocalDecisionCache.ts"
import * as LocalJsonFile from "./LocalJsonFile.ts"
import { LocalPaths } from "./LocalPaths.ts"
import { ModelPrice } from "./TraitsConfig/PreludeAgentConfiguration.ts"

/** LiteLLM's table of what models charge, as the raw file on GitHub, and through GitHub's API for when the raw file cannot be had. */
export const pricesUrl = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
export const pricesApiUrl =
  "https://api.github.com/repos/BerriAI/litellm/contents/model_prices_and_context_window.json?ref=main"

/** How long fetched prices are used before they are fetched again. */
const maxAge = Duration.hours(24)

/** How long after prices were fetched, or failed to be, before a model they do not list has them fetched again. */
const refetchAfter = Duration.minutes(1)

/** How long a fetch of the table may take. */
const fetchTimeout = Duration.seconds(10)

/** A model's entry in LiteLLM's table, with its prices in US dollars a token. Entries without both an input and an output price are left out, so that no cost is understated. */
const LiteLlmEntry = S.Struct({
  input_cost_per_token: S.Finite,
  output_cost_per_token: S.Finite,
  cache_read_input_token_cost: S.Finite.pipe(S.optionalKey),
  cache_creation_input_token_cost: S.Finite.pipe(S.optionalKey)
})

/** The providers whose own APIs LiteLLM names models of with their prefix, such as openai/gpt-5.5: a model named without a provider is priced as its maker prices it, rather than as a cloud or reseller does. */
const makers = ["anthropic", "deepseek", "gemini", "mistral", "openai", "xai"]

/** Prices kept in traits/.cache, by the lower-case name of the model they are for, with when they were fetched, in milliseconds since the Unix epoch. */
const SavedPrices = S.Struct({
  fetchedAt: S.Finite,
  models: S.Record(S.String, ModelPrice)
})

/** The prices in LiteLLM's table, by the lower-case name of each model, also without its maker's prefix. */
export const pricesOf = (document: unknown): Record<string, ModelPrice> => {
  const entries = pipe(
    S.decodeUnknownOption(S.Record(S.String, S.Unknown))(document),
    Option.match({ onNone: () => [], onSome: Record.toEntries }),
    Array.flatMap(([name, entry]) =>
      Option.match(S.decodeUnknownOption(LiteLlmEntry)(entry), {
        onNone: () => [],
        onSome: (prices): ReadonlyArray<readonly [string, ModelPrice]> => [
          [
            pipe(name, String.trim, String.toLowerCase),
            {
              input: prices.input_cost_per_token * 1_000_000,
              output: prices.output_cost_per_token * 1_000_000,
              ...(prices.cache_read_input_token_cost === undefined
                ? {}
                : { cacheRead: prices.cache_read_input_token_cost * 1_000_000 }),
              ...(prices.cache_creation_input_token_cost === undefined
                ? {}
                : { cacheWrite: prices.cache_creation_input_token_cost * 1_000_000 })
            }
          ]
        ]
      })
    )
  )
  const unprefixed = Array.flatMap(entries, ([name, price]): ReadonlyArray<readonly [string, ModelPrice]> => {
    const [maker, model] = pipe(name, String.split("/"))
    return maker !== undefined && model !== undefined && Array.contains(makers, maker) ? [[model, price]] : []
  })
  return { ...Record.fromEntries(unprefixed), ...Record.fromEntries(entries) }
}

/** What models charge, as LiteLLM's table says. The table is kept in the workspace's traits/.cache and fetched again once it is a day old, or sooner, at most once a minute, when it does not list a model asked about; when it cannot be fetched, the copy kept is used. */
export const make = Effect.gen(function* () {
  const paths = yield* LocalPaths
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const client = yield* HttpClient.HttpClient
  const services = yield* Effect.context<FileSystem.FileSystem | Path.Path | LocalPaths>()
  const file = path.join(paths.cache, "prices.json")
  const saved = yield* Ref.make<Option.Option<typeof SavedPrices.Type>>(Option.none())
  const triedAt = yield* Ref.make<Option.Option<number>>(Option.none())
  const lock = yield* Semaphore.make(1)

  const loadSaved = yield* Effect.cached(
    LocalJsonFile.read(file, SavedPrices).pipe(
      Effect.flatMap((prices) => Ref.set(saved, Option.some(prices))),
      Effect.ignore
    )
  )

  const fetchFrom = (url: string, accept: string) =>
    client.get(url, { headers: { accept, "user-agent": `traits/${PackageJson.version}` } }).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.json),
      Effect.timeout(fetchTimeout),
      Effect.map(pricesOf),
      Effect.filterOrFail(
        (models) => !Record.isEmptyRecord(models),
        () => "The table lists no prices."
      ),
      Effect.option
    )

  const fetchPrices = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    yield* Ref.set(triedAt, Option.some(now))
    const fetched = yield* fetchFrom(pricesUrl, "application/json").pipe(
      Effect.flatMap(
        Option.match({
          onSome: (models) => Effect.succeedSome(models),
          onNone: () => fetchFrom(pricesApiUrl, "application/vnd.github.raw+json")
        })
      )
    )
    if (Option.isNone(fetched)) {
      return yield* Effect.logWarning("Model prices could not be fetched from LiteLLM, so the prices kept are used.")
    }
    const prices = { fetchedAt: now, models: fetched.value }
    yield* Ref.set(saved, Option.some(prices))
    yield* fs.makeDirectory(paths.cache, { recursive: true }).pipe(
      Effect.andThen(LocalDecisionCache.ensureIgnored),
      Effect.andThen(LocalJsonFile.write(file, prices)),
      Effect.catch((error) => Effect.logWarning(`Model prices could not be kept: ${error.message}`))
    )
  })

  return {
    /** What the model charges, if the table lists it. */
    priceOf: (model: string) =>
      Effect.gen(function* () {
        yield* loadSaved
        const name = pipe(model, String.trim, String.toLowerCase)
        const now = yield* Clock.currentTimeMillis
        const current = yield* Ref.get(saved)
        const ago = (time: Option.Option<number>) => Option.map(time, (at) => Duration.millis(now - at))
        const fetchedAgo = ago(Option.map(current, ({ fetchedAt }) => fetchedAt))
        const stale = Option.match(fetchedAgo, {
          onNone: () => true,
          onSome: (age) => Duration.isGreaterThanOrEqualTo(age, maxAge)
        })
        const unlisted = Option.match(current, { onNone: () => true, onSome: ({ models }) => !(name in models) })
        // Whether fetched or failed, the table is not asked for again within the minute.
        const tried = yield* Ref.get(triedAt)
        const recent = Array.some([fetchedAgo, ago(tried)], (age) =>
          Option.exists(age, Duration.isLessThan(refetchAfter))
        )
        if ((stale || unlisted) && !recent) {
          yield* fetchPrices
        }
        const prices = yield* Ref.get(saved)
        return Option.flatMap(prices, ({ models }) => Record.get(models, name))
      }).pipe(Semaphore.withPermit(lock), Effect.provideContext(services))
  }
})
