import type { SqlMigrationSnapshot } from "@alchemy.run/sql/Migrations/Embedded"
import type { DurableObjectNamespace, DurableObjectState } from "@cloudflare/workers-types"
import { Effect, String } from "effect"
import { FetchHttpClient } from "effect/http"
import { route, version } from "traits/Database/Batch.ts"

import * as LocalIdentity from "./LocalIdentity.ts"
import releases from "./releases.json" with { type: "json" }
import { repository } from "./repository.ts"
import { make, migrate, type Query, type Value } from "./Store.ts"

declare const TRAITS_MIGRATIONS: SqlMigrationSnapshot

export class TraitsStoreObject {
  readonly handle: (request: Request) => Promise<Response>

  constructor({ storage }: DurableObjectState) {
    const query: Query = <Row extends Record<string, Value>>(sql: string, ...params: Array<Value>) =>
      storage.sql.exec<Row>(sql, ...params).toArray()
    migrate(storage, TRAITS_MIGRATIONS)
    this.handle = make(query, (run) => storage.transactionSync(run))
  }

  fetch(request: Request) {
    return this.handle(request)
  }
}

interface Bindings extends LocalIdentity.Bindings {
  readonly MANAGED: string
  readonly STORES: DurableObjectNamespace
}

export default {
  fetch(request: Request, env: Bindings) {
    return Effect.runPromise(
      Effect.gen(function* () {
        const { pathname, origin } = new URL(request.url)
        if (pathname === "/version" && request.method === "GET")
          return Response.json({
            protocol: version,
            managed: env.MANAGED === "yes",
            release: releases.length,
            revision: releases.at(-1),
            owner: env.OWNER_ID,
            clientId: env.GITHUB_CLIENT_ID
          })
        if (pathname === "/session" && request.method === "POST")
          return yield* LocalIdentity.exchange(request, env).pipe(Effect.provide(FetchHttpClient.layer))
        if (pathname !== route || request.method !== "POST") return new Response(null, { status: 404 })
        const auth = request.headers.get("authorization")
        if (auth === null || (!String.startsWith(auth, "Session ") && !String.startsWith(auth, "Bearer ")))
          return new Response(null, { status: 401 })
        const name = yield* (
          String.startsWith(auth, "Session ")
            ? LocalIdentity.repository({ env, origin, token: String.slice(auth, 8) })
            : repository({
                token: String.slice(auth, 7),
                audience: origin,
                owner: env.OWNER_ID,
                authorization: env.AUTHORIZATION
              })
        ).pipe(Effect.orElseSucceed(() => undefined))
        if (name === undefined) return new Response(null, { status: 403 })
        const stub = env.STORES.getByName(name)
        const body = yield* Effect.promise(() => request.text())
        return yield* Effect.promise(() => stub.fetch("https://store.internal/", { method: "POST", body }))
      })
    )
  }
}
