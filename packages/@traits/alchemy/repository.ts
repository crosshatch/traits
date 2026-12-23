import { Effect } from "effect"
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"

import { allows, type Authorization } from "./Authorization.ts"

const issuer = "https://token.actions.githubusercontent.com"
const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`))

/** Only workflows executing trusted repository code can populate the shared store. */
export const repository = Effect.fnUntraced(function* ({
  token,
  audience,
  owner,
  authorization = {},
  resolve = keys
}: {
  readonly token: string
  readonly audience: string
  readonly owner: string
  readonly authorization?: Authorization
  readonly resolve?: JWTVerifyGetKey
}) {
  const { payload } = yield* Effect.tryPromise({
    try: () =>
      jwtVerify(token, resolve, {
        algorithms: ["RS256"],
        issuer,
        audience,
        requiredClaims: ["exp", "iat", "repository_id", "repository_owner_id", "event_name"]
      }),
    catch: () => "InvalidIdentity" as const
  })
  if (
    payload.repository_owner_id !== owner ||
    typeof payload.repository_id !== "string" ||
    !/^[1-9][0-9]*$/u.test(payload.repository_id)
  )
    return
  if (!allows(authorization, payload)) return
  return `github:${payload.repository_id}`
})
