import { Effect, pipe, Schema as S } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import { EncryptJWT, jwtDecrypt } from "jose"

import type { Authorization } from "./Authorization.ts"

export interface Bindings {
  readonly OWNER_ID: string
  readonly AUTHORIZATION: Authorization
  readonly GITHUB_CLIENT_ID: string
  readonly SESSION_KEY: string
}

const Name = S.String.check(S.isPattern(/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/u))
const Exchange = S.Union([
  S.Struct({ repository: Name, deviceCode: S.NonEmptyString }),
  S.Struct({ repository: Name, credential: S.NonEmptyString })
])
const OAuth = S.Union([S.Struct({ access_token: S.NonEmptyString }), S.Struct({ error: S.String })])
const User = S.Struct({ id: S.Int, login: S.NonEmptyString })
const Repo = S.Struct({ id: S.Int, owner: S.Struct({ id: S.Int }) })
const Permission = S.Struct({ permission: S.String, user: S.Struct({ id: S.Int }) })

const key = (env: Bindings) => Uint8Array.fromHex(env.SESSION_KEY)
const denied = () => new Response(null, { status: 403 })
const seal = (env: Bindings, audience: string) => (claims: Record<string, string>, expires: string) =>
  Effect.promise(() =>
    new EncryptJWT(claims)
      .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
      .setIssuer(env.OWNER_ID)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expires)
      .encrypt(key(env))
  )

const open = (env: Bindings, audience: string) => (token: string) =>
  Effect.tryPromise({
    try: () =>
      jwtDecrypt(token, key(env), {
        issuer: env.OWNER_ID,
        audience,
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
        requiredClaims: ["exp"]
      }),
    catch: () => "InvalidIdentity" as const
  })

const allowed = (env: Bindings, id: string) =>
  env.GITHUB_CLIENT_ID !== "" &&
  (env.AUTHORIZATION.repositoryIds === undefined || env.AUTHORIZATION.repositoryIds.includes(id))

export const repository = Effect.fnUntraced(function* ({
  env,
  origin,
  token
}: {
  readonly env: Bindings
  readonly origin: string
  readonly token: string
}) {
  const { payload } = yield* pipe(token, open(env, origin))
  if (payload.kind === "session" && typeof payload.repo === "string" && allowed(env, payload.repo))
    return `github:${payload.repo}`
  return undefined
})

/** Only the Worker redeems device codes. The CLI receives an encrypted, repository-bound renewal credential. */
export const exchange = Effect.fn("LocalIdentity.exchange")(
  function* (request: Request, env: Bindings) {
    if (env.GITHUB_CLIENT_ID === "") return denied()
    const body = yield* Effect.promise(() => request.json().catch(() => undefined)).pipe(
      Effect.flatMap(S.decodeUnknownEffect(Exchange, { onExcessProperty: "error" }))
    )
    if (/\/\.{1,2}$/u.test(body.repository)) return denied()
    const { origin } = new URL(request.url)
    const encrypt = seal(env, origin)
    let token: string
    let expected: string | undefined
    if ("deviceCode" in body) {
      const result = yield* HttpClientRequest.post("https://github.com/login/oauth/access_token").pipe(
        HttpClientRequest.acceptJson,
        HttpClientRequest.bodyJsonUnsafe({
          client_id: env.GITHUB_CLIENT_ID,
          device_code: body.deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code"
        }),
        HttpClient.execute,
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(OAuth))
      )
      if ("error" in result)
        return result.error === "authorization_pending" || result.error === "slow_down"
          ? Response.json({ pending: result.error }, { status: 202 })
          : denied()
      token = result.access_token
    } else {
      const { payload } = yield* pipe(body.credential, open(env, origin))
      if (
        payload.kind !== "renew" ||
        payload.name !== body.repository ||
        typeof payload.repo !== "string" ||
        typeof payload.token !== "string" ||
        payload.client !== env.GITHUB_CLIENT_ID
      )
        return denied()
      token = payload.token
      expected = payload.repo
    }
    const get = (path: string) =>
      HttpClientRequest.get(`https://api.github.com/${path}`).pipe(
        HttpClientRequest.bearerToken(token),
        HttpClientRequest.setHeader("user-agent", "traits-store"),
        HttpClient.execute,
        Effect.flatMap(HttpClientResponse.filterStatusOk)
      )
    const user = yield* get("user").pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(User)))
    const base = `repos/${body.repository}`
    const repo = yield* get(base).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Repo)))
    const id = String(repo.id)
    if (String(repo.owner.id) !== env.OWNER_ID || !allowed(env, id) || (expected !== undefined && expected !== id))
      return denied()
    const permission = yield* get(`${base}/collaborators/${encodeURIComponent(user.login)}/permission`).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Permission))
    )
    if (permission.user.id !== user.id || !["admin", "write", "maintain"].includes(permission.permission))
      return denied()
    const session = yield* encrypt({ kind: "session", repo: id }, "5m")
    const credential =
      "credential" in body
        ? body.credential
        : yield* encrypt({ kind: "renew", name: body.repository, repo: id, token, client: env.GITHUB_CLIENT_ID }, "8h")
    return Response.json({ session, credential }, { headers: { "cache-control": "no-store" } })
  },
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
  Effect.timeout("20 seconds"),
  Effect.orElseSucceed(denied)
)
