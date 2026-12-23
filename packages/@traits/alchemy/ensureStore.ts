import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { Effect, pipe, Result, Schedule, Schema as S } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { version } from "traits/Database/Batch.ts"

import releases from "./releases.json" with { type: "json" }

class ProvisionError extends S.TaggedError<ProvisionError>()("ProvisionError", { message: S.String }) {}
const failure = (message: string) => ProvisionError.make({ message })

const deploy = Effect.tryPromise({
  try: (signal) =>
    promisify(execFile)(
      process.execPath,
      [fileURLToPath(new URL("../bin/cli.js", import.meta.resolve("alchemy"))), "deploy", "--stage", "prod", "--yes"],
      { cwd: import.meta.dirname, timeout: 240000, signal }
    ),
  catch: () => failure("Alchemy deployment failed. Check Cloudflare credentials and the traits-store stack.")
}).pipe(Effect.asVoid)

const Version = S.Struct({
  protocol: S.Int,
  owner: S.String,
  clientId: S.String.pipe(S.optionalKey),
  managed: S.Boolean.pipe(S.optionalKey),
  release: S.Int.pipe(S.optionalKey),
  revision: S.String.pipe(S.optionalKey)
})
const Account = S.Struct({ result: S.Struct({ subdomain: S.String.check(S.isPattern(/^[a-z0-9-]+$/u)) }) })

interface Options {
  readonly clientId?: string
  readonly configured?: string | undefined
  readonly store: string
  readonly owner: string
  readonly account: string
  readonly token: string
}

export const ensureStore = Effect.fn("ensureStore")(
  function* (
    { store, owner, account, token, configured, clientId = "" }: Options,
    {
      provision = deploy,
      history = releases
    }: { readonly provision?: typeof deploy; readonly history?: ReadonlyArray<string> } = {}
  ) {
    const inspect = Effect.fnUntraced(function* (origin: string) {
      const response = yield* HttpClient.get(`${origin}/version`).pipe(Effect.timeout("10 seconds"))
      if (response.status !== 200) return yield* failure(`Traits store unavailable (HTTP ${response.status})`)
      const metadata = yield* pipe(response, HttpClientResponse.schemaBodyJson(Version))
      if (metadata.owner !== owner) return yield* failure("Incompatible Traits store owner")
      return metadata
    })
    const check = Effect.fnUntraced(function* (origin: string) {
      const metadata = yield* inspect(origin)
      if (metadata.protocol !== version)
        return yield* failure("Incompatible Traits store protocol. Upgrade the Worker in place.")
      if (
        store === "cloudflare" &&
        (metadata.managed !== true ||
          metadata.clientId !== clientId ||
          metadata.release !== history.length ||
          metadata.revision !== history.at(-1))
      )
        return yield* failure("Worker release does not match the action")
      return origin
    })
    const mismatch = failure("Action store must match store.url in traits.json")
    if (store !== "cloudflare") {
      const url = yield* Effect.try({ try: () => new URL(store), catch: () => failure("Invalid Traits store URL") })
      if (url.protocol !== "https:" || url.href !== `${url.origin}/`)
        return yield* failure("Expected an HTTPS Traits store origin")
      if (configured !== undefined && configured !== url.origin) return yield* mismatch
      return yield* check(url.origin)
    }
    if (!/^[a-f0-9]{32}$/u.test(account) || token === "")
      return yield* failure("Cloudflare account ID and API token are required")
    const api = (path: string) =>
      HttpClientRequest.get(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/${path}`).pipe(
        HttpClientRequest.bearerToken(token),
        HttpClient.execute,
        Effect.timeout("15 seconds")
      )
    const domain = yield* api("subdomain")
    if (domain.status !== 200) return yield* failure(`Cannot read workers.dev subdomain (HTTP ${domain.status})`)
    const { result } = yield* pipe(domain, HttpClientResponse.schemaBodyJson(Account))
    const origin = `https://traits-store.${result.subdomain}.workers.dev`
    if (configured !== undefined && configured !== origin) return yield* mismatch
    const script = yield* api("scripts/traits-store/script-settings")
    if (script.status !== 200 && script.status !== 404)
      return yield* failure(`Cannot inspect traits-store (HTTP ${script.status})`)
    if (script.status === 200) {
      const current = yield* inspect(origin)
      const { release, revision } = current
      if (current.managed !== true || release === undefined || release < 1 || revision === undefined)
        return yield* failure("Unmanaged or legacy Worker. Upgrade it from its original stack and supply its URL.")
      if (release > history.length || history[release - 1] !== revision || current.protocol > version)
        return yield* failure("Refusing to overwrite a newer or divergent Worker")
      if (current.clientId !== clientId)
        return yield* failure(
          "GitHub App client ID differs from the deployed Worker. Preserve it or update the stack manually."
        )
      if (release === history.length) {
        if (current.protocol !== version) return yield* failure("Incompatible Traits store protocol")
        return origin
      }
    }
    // A concurrent provisioning job can win. Verify the live revision even after a failed deployment.
    const deployment = yield* Effect.result(provision)
    return yield* check(origin).pipe(
      Effect.retry({
        times: 10,
        schedule: Schedule.spaced("2 seconds"),
        while: (cause) => !(cause instanceof S.SchemaError)
      }),
      Effect.mapError((cause) => (Result.isFailure(deployment) ? deployment.failure : cause))
    )
  },
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" })
)
