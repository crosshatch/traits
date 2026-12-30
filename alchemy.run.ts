import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Github from "@alchemy.run/github"
import * as Alchemy from "alchemy"
import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"

const repository = { owner: "crosshatch", repository: "traits" }

const permissionGroups = (scope: string) =>
  pipe(
    Cloudflare.ApiToken.PERMISSION_GROUPS,
    Array.filter((group) => Array.some(group.scopes, (value) => value === scope)),
    // Cloudflare forbids token-management permissions on sub-tokens.
    Array.filter(
      (group) =>
        group.id !== "eb56a6953c034b9d97dd838155666f06" && // Account API Tokens Read
        group.id !== "5bc3f8b21c554832afc660159ab75fa4" // Account API Tokens Write
    ),
    Array.map((v) => ({ id: v.id }))
  )

export default Alchemy.Stack(
  "traits-bootstrap",
  {
    state: Cloudflare.state(),
    providers: Layer.mergeAll(Cloudflare.providers(), Github.providers())
  },
  Effect.gen(function* () {
    const accountId = yield* Config.NonEmptyString("CLOUDFLARE_ACCOUNT_ID")
    const openrouterApiKey = yield* Config.Redacted("OPENROUTER_API_KEY")
    const axiomToken = yield* Config.Redacted("AXIOM_TOKEN")
    const account = `com.cloudflare.api.account.${accountId}`

    const { value } = yield* Cloudflare.ApiToken.AccountApiToken("GitHubDeployToken", {
      accountId,
      policies: [
        {
          effect: "allow",
          permissionGroups: permissionGroups("com.cloudflare.api.account"),
          resources: { [account]: "*" }
        },
        {
          effect: "allow",
          // Website custom domains require zone lookup and management permissions.
          permissionGroups: permissionGroups("com.cloudflare.api.account.zone"),
          resources: { [account]: { "com.cloudflare.api.account.zone.*": "*" } }
        }
      ]
    })

    yield* Github.Variables({
      ...repository,
      variables: {
        CLOUDFLARE_ACCOUNT_ID: accountId
      }
    })
    yield* Github.Secrets({
      ...repository,
      secrets: {
        AXIOM_TOKEN: axiomToken,
        CLOUDFLARE_API_TOKEN: value,
        OPENROUTER_API_KEY: openrouterApiKey
      }
    })
  })
)
