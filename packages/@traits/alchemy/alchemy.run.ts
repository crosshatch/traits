import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Config, Effect } from "effect"

import * as TraitsStore from "./TraitsStore.ts"

export default Alchemy.Stack(
  "traits-store",
  {
    state: Cloudflare.state(),
    providers: Cloudflare.providers()
  },
  Effect.gen(function* () {
    const ownerId = yield* Config.NonEmptyString("GITHUB_REPOSITORY_OWNER_ID")
    const githubClientId = yield* Config.String("TRAITS_GITHUB_CLIENT_ID").pipe(Config.withDefault(""))
    const store = yield* TraitsStore.make("Store", { ownerId, githubClientId, managed: true })
    return { url: store.url }
  })
)
