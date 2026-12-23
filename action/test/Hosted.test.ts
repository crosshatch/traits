import { DatabaseSync } from "node:sqlite"

import { assert, it } from "@effect/vitest"
import { ensureStore } from "@traits/alchemy/ensureStore"
import * as LocalIdentity from "@traits/alchemy/LocalIdentity"
import { repository } from "@traits/alchemy/repository"
import { make, migrate } from "@traits/alchemy/Store"
import { Effect, Match, String, Schema as S } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { generateKeyPair, SignJWT } from "jose"

import { migrations, storageFor } from "./Storage.ts"

const encode = S.encodeEffect(S.fromJsonString(S.Unknown))
const origin = "https://traits-store.example.workers.dev"
const options = { owner: "42", account: String.repeat("a", 32), token: "secret", store: "cloudflare" }

it.effect("provisions and upgrades only along managed release history, leaving URL-only stores untouched", () =>
  Effect.gen(function* () {
    let deployments = 0
    let history = ["first"]
    let revision = ""
    let managed = true
    let clientId = ""
    const provision = Effect.sync(() => {
      deployments++
      revision = history.at(-1)!
    })
    const client = HttpClient.make((request) =>
      Effect.sync(() => {
        const reply = (response: Response) => HttpClientResponse.fromWeb(request, response)
        if (request.url === `${origin}/version`) {
          assert.isUndefined(request.headers.authorization)
          return reply(
            Response.json({
              protocol: 4,
              owner: options.owner,
              clientId,
              managed,
              revision,
              release: deployments
            })
          )
        }
        assert.strictEqual(request.headers.authorization, "Bearer secret")
        if (String.endsWith(request.url, "/subdomain"))
          return reply(Response.json({ result: { subdomain: "example" } }))
        assert.isTrue(String.endsWith(request.url, "/scripts/traits-store/script-settings"))
        return reply(new Response(null, { status: deployments === 0 ? 404 : 200 }))
      })
    )
    const ensure = (store: string) =>
      ensureStore({ ...options, store }, { provision, history }).pipe(
        Effect.provideService(HttpClient.HttpClient, client)
      )
    const first = yield* ensure("cloudflare")
    const second = yield* ensure("cloudflare")
    const direct = yield* ensure(origin)
    assert.deepEqual([first, second, direct], [origin, origin, origin])
    assert.strictEqual(deployments, 1)
    history = ["first", "second"]
    managed = false
    yield* Effect.flip(ensure("cloudflare"))
    managed = true
    clientId = "another-app"
    yield* Effect.flip(ensure("cloudflare"))
    clientId = ""
    yield* ensure(origin)
    assert.strictEqual(deployments, 1)
    yield* ensure("cloudflare")
    yield* ensure("cloudflare")
    assert.strictEqual(deployments, 2)
    history = ["first"]
    const older = yield* Effect.flip(ensure("cloudflare"))
    assert.include(older.message, "newer or divergent")
    history = ["first", "fork", "third"]
    yield* Effect.flip(ensure("cloudflare"))
    assert.strictEqual(deployments, 2)
  })
)

it.effect("routes only verified GitHub identities for this owner, audience and allowed event", () =>
  Effect.gen(function* () {
    const { publicKey, privateKey } = yield* Effect.promise(() => generateKeyPair("RS256"))
    const identify = Effect.fnUntraced(function* (event: string, audience: string = origin) {
      const token = yield* Effect.promise(() =>
        new SignJWT({
          repository_id: "123",
          repository_owner_id: "42",
          event_name: event,
          ref: "refs/heads/main",
          workflow_ref: "acme/project/.github/workflows/check.yml@refs/heads/main"
        })
          .setProtectedHeader({ alg: "RS256" })
          .setIssuer("https://token.actions.githubusercontent.com")
          .setAudience(audience)
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(privateKey)
      )
      return {
        token,
        audience: origin,
        owner: "42",
        resolve: () => Promise.resolve(publicKey)
      }
    })
    const valid = yield* identify("push")
    const pull = yield* identify("pull_request")
    const other = yield* identify("push", "https://other.example")
    const repo = yield* repository(valid)
    const denied = yield* repository({ ...valid, owner: "43" })
    const untrusted = yield* repository(pull)
    const rejected = yield* Effect.flip(repository(other))
    const restricted = yield* repository({
      ...valid,
      authorization: {
        refs: ["refs/heads/main"],
        workflowRefs: ["acme/project/.github/workflows/check.yml@refs/heads/main"],
        repositoryIds: ["123"]
      }
    })
    const wrongRepo = yield* repository({ ...valid, authorization: { repositoryIds: ["321"] } })
    const missingEnvironment = yield* repository({ ...valid, authorization: { environments: ["production"] } })
    const empty = yield* repository({ ...valid, authorization: { events: [] } })
    assert.strictEqual(restricted, "github:123")
    assert.isUndefined(wrongRepo)
    assert.isUndefined(missingEnvironment)
    assert.isUndefined(empty)
    assert.strictEqual(repo, "github:123")
    assert.isUndefined(denied)
    assert.isUndefined(untrusted)
    assert.strictEqual(rejected, "InvalidIdentity")
  })
)

it.effect("restricts batches to cache queries and rolls back a failed write", () =>
  Effect.gen(function* () {
    using db = new DatabaseSync(":memory:")
    const storage = storageFor(db)
    const { query, transactionSync } = storage
    migrate(storage, migrations)
    const handle = make(query, transactionSync)
    const send = (body: unknown) =>
      encode(body).pipe(
        Effect.flatMap((data) => Effect.promise(() => handle(new Request(origin, { method: "POST", body: data }))))
      )
    const insert = { sql: 'insert into "models" (provider,model) values (?,?)', params: ["openai", "example"] }
    for (const sql of [
      "DROP TABLE models",
      "select 1; drop table models",
      "PRAGMA foreign_keys=OFF",
      'delete from "__alchemy_migrations"',
      'update "sqlite_schema" set sql=null',
      "BEGIN",
      "select * from __alchemy_migrations"
    ]) {
      const arbitrary = yield* send([insert, { sql, params: [] }])
      assert.strictEqual(arbitrary.status, 400)
    }
    const failed = yield* send([insert, { sql: insert.sql, params: [] }])
    assert.strictEqual(failed.status, 500)
    assert.lengthOf(query("SELECT * FROM models"), 0)
    const success = yield* send([insert])
    assert.strictEqual(success.status, 200)
    migrate(storage, migrations)
    assert.lengthOf(query("SELECT * FROM models"), 1)
  })
)

it.effect("binds device login to the same repository as Actions and checks permissions again on renewal", () =>
  Effect.gen(function* () {
    const env = {
      OWNER_ID: "42",
      GITHUB_CLIENT_ID: "app",
      SESSION_KEY: String.repeat("a", 64),
      AUTHORIZATION: { repositoryIds: ["123"] }
    }
    let permission = "write"
    const client = HttpClient.make((request) =>
      Effect.sync(() => {
        const path = new URL(request.url).pathname
        if (path !== "/login/oauth/access_token")
          assert.strictEqual(request.headers.authorization, "Bearer github-token")
        const data = Match.value(path).pipe(
          Match.when("/login/oauth/access_token", () => ({ access_token: "github-token" })),
          Match.when("/user", () => ({ id: 1, login: "dev" })),
          Match.when("/repos/acme/project", () => ({ id: 123, owner: { id: 42 } })),
          Match.when("/repos/acme/project/collaborators/dev/permission", () => ({ permission, user: { id: 1 } })),
          Match.orElse(() => assert.fail("Unexpected GitHub endpoint"))
        )
        return HttpClientResponse.fromWeb(request, Response.json(data))
      })
    )
    const exchange = (body: Record<string, string>, bindings = env) =>
      encode({ repository: "acme/project", ...body }).pipe(
        Effect.flatMap((data) =>
          LocalIdentity.exchange(
            new Request(`${origin}/session`, {
              method: "POST",
              body: data
            }),
            bindings
          )
        ),
        Effect.provideService(HttpClient.HttpClient, client)
      )
    const device = { deviceCode: "code" }
    const wrongOwner = yield* exchange(device, { ...env, OWNER_ID: "99" })
    assert.strictEqual(wrongOwner.status, 403)
    const response = yield* exchange(device)
    const { session, credential } = yield* Effect.promise(
      () => response.json() as Promise<{ readonly session: string; readonly credential: string }>
    )
    const name = yield* LocalIdentity.repository({ env, origin, token: session })
    const misuse = yield* LocalIdentity.repository({ env, origin, token: credential })
    const wrongOrigin = yield* Effect.flip(
      LocalIdentity.repository({ env, origin: "https://other.example", token: session })
    )
    assert.strictEqual(name, "github:123")
    assert.isUndefined(misuse)
    assert.strictEqual(wrongOrigin, "InvalidIdentity")
    const wrongRepo = yield* exchange({ credential, repository: "acme/other" })
    assert.strictEqual(wrongRepo.status, 403)
    const renewed = yield* exchange({ credential })
    assert.strictEqual(renewed.status, 200)
    permission = "read"
    const revoked = yield* exchange({ credential })
    assert.strictEqual(revoked.status, 403)
    const readOnly = yield* exchange(device)
    assert.strictEqual(readOnly.status, 403)
  })
)

it.effect("adopts existing caches and retries a failed migration without losing rows", () =>
  Effect.sync(() => {
    using db = new DatabaseSync(":memory:")
    const storage = storageFor(db)
    const initial = migrations.records[0]!
    db.exec("create table migrations(version integer primary key);insert into migrations values (1)")
    db.exec(initial.sql)
    db.exec("insert into models(provider,model) values ('openai','example')")
    migrate(storage, migrations)
    const next = {
      ...initial,
      name: "20990101000000_test",
      hash: String.repeat("f", 64),
      statements: ["alter table models add column extra text", "invalid SQL"]
    }
    const upgrade = { ...migrations, records: [...migrations.records, next] }
    assert.throws(() => migrate(storage, upgrade))
    assert.lengthOf(storage.query("select * from __alchemy_migrations"), migrations.records.length)
    next.statements.pop()
    migrate(storage, upgrade)
    migrate(storage, upgrade)
    assert.lengthOf(storage.query("select extra from models where model='example'"), 1)
    assert.lengthOf(storage.query("select * from __alchemy_migrations"), upgrade.records.length)
  })
)
