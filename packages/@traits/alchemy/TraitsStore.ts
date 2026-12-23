import { fileURLToPath } from "node:url"

import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect } from "effect"
import * as JsonString from "traits/util/JsonString.ts"

import type { Authorization } from "./Authorization.ts"
import { snapshot } from "./Snapshot.ts"

export const make = Effect.fn("TraitsStore.make")(function* (
  id: string,
  props: {
    readonly ownerId: string
    readonly githubClientId?: string
    readonly name?: string
    readonly managed?: boolean
    readonly authorization?: Authorization
  }
) {
  const migrations = yield* snapshot.pipe(Effect.flatMap(JsonString.stringifyUnknownEffect), Effect.orDie)
  const secret = yield* Alchemy.makeRandom(`${id}SessionKey`)
  return yield* Cloudflare.Worker(id, {
    main: fileURLToPath(new URL("Worker.ts", import.meta.url)),
    build: { input: { transform: { define: { TRAITS_MIGRATIONS: migrations } } } },
    name: props.name ?? "traits-store",
    workersDev: { enabled: true, previewsEnabled: false },
    env: {
      MANAGED: props.managed === true && props.authorization === undefined ? "yes" : "no",
      OWNER_ID: props.ownerId,
      GITHUB_CLIENT_ID: props.githubClientId ?? "",
      SESSION_KEY: secret,
      AUTHORIZATION: props.authorization ?? {},
      STORES: Cloudflare.DurableObject("TraitsStoreObject", { storage: "sqlite" })
    }
  })
})
