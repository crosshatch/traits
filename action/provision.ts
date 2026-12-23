import { NodeRuntime, NodeServices } from "@effect/platform-node"
import { ensureStore } from "@traits/alchemy/ensureStore"
import { Config, Effect, FileSystem } from "effect"
import { FetchHttpClient } from "effect/http"
import { TraitsConfig, filename } from "traits/TraitsConfig/index.ts"
import * as JsonString from "traits/util/JsonString.ts"

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const exists = yield* fs.exists(filename)
  const configured = exists
    ? yield* fs.readFileString(filename).pipe(
        Effect.flatMap(JsonString.decode(TraitsConfig)),
        Effect.map((config) => config.store?.url)
      )
    : undefined
  const input = yield* Config.String("STORE").pipe(Config.withDefault(""))
  const store = input || configured
  if (store === undefined || store === "") return
  yield* Config.NonEmptyString("ACTIONS_ID_TOKEN_REQUEST_URL")
  yield* Config.NonEmptyString("ACTIONS_ID_TOKEN_REQUEST_TOKEN")
  const output = yield* Config.NonEmptyString("GITHUB_OUTPUT")
  const options = yield* Config.all({
    clientId: Config.String("TRAITS_GITHUB_CLIENT_ID").pipe(Config.withDefault("")),
    owner: Config.NonEmptyString("GITHUB_REPOSITORY_OWNER_ID"),
    account: Config.String("CLOUDFLARE_ACCOUNT_ID").pipe(Config.withDefault("")),
    token: Config.String("CLOUDFLARE_API_TOKEN").pipe(Config.withDefault(""))
  })
  const url = yield* ensureStore({ ...options, store, configured })
  yield* fs.writeFileString(output, `url=${url}\n`, { flag: "a" })
}).pipe(Effect.provide([NodeServices.layer, FetchHttpClient.layer]), NodeRuntime.runMain)
