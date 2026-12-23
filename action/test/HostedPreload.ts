import { env } from "node:process"
import { DatabaseSync } from "node:sqlite"

import { make, migrate } from "@traits/alchemy/Store"
import { route, version } from "traits/Database/Batch.ts"
import * as OfflineProvider from "traits/test/workers/OfflineProvider.ts"

import { migrations, storageFor } from "./Storage.ts"

// Exercise the real HTTP client across CLI processes, with a disk-backed stand-in for the object's SQL API.
globalThis.fetch = (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  if (url.hostname === "oidc.example" && url.searchParams.get("audience") === "https://store.example")
    return Promise.resolve(Response.json({ value: "issued" }))
  if (url.href === "https://github.com/login/device/code")
    return Promise.resolve(
      Response.json({ device_code: "device", user_code: "TEST-1234", interval: 1, expires_in: 60 })
    )
  if (url.href === "https://store.example/version")
    return Promise.resolve(Response.json({ protocol: version, owner: "42", clientId: "example" }))
  if (url.href === "https://store.example/session")
    return request
      .json()
      .then(({ repository, credential, deviceCode }) =>
        repository === "acme/project" && (credential === "renew" || deviceCode === "device")
          ? Response.json({ session: "local", credential: "renew" })
          : new Response(null, { status: 403 })
      )
  if (url.hostname !== "store.example") return OfflineProvider.fetch(input, init)
  if (
    (request.headers.get("authorization") !== "Bearer issued" &&
      request.headers.get("authorization") !== "Session local") ||
    url.pathname !== route
  )
    return Promise.resolve(new Response(null, { status: 403 }))
  const db = new DatabaseSync(`${env.RUNNER_TEMP}/hosted.sqlite`)
  const storage = storageFor(db)
  migrate(storage, migrations)
  const handle = make(storage.query, storage.transactionSync)
  return handle(request).finally(() => db.close())
}
