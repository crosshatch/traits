import * as Array from "effect/Array"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Record from "effect/Record"
import * as Redacted from "effect/Redacted"
import * as S from "effect/Schema"

import type { ModelProvider } from "./ModelProvider.ts"

/** The environment lacks variables that the provider's credentials are read from. */
export class CredentialsError extends S.TaggedError<CredentialsError, { readonly brand: unique symbol }>()(
  "CredentialsError",
  {
    variables: S.Array(S.String).annotateKey({ description: "The variables that are unset or empty." })
  }
) {
  override get message() {
    return `These environment variables are not set: ${Array.join(this.variables, ", ")}.`
  }
}

/** The environment variables each provider's credentials are read from. */
export const variables = {
  openai: { apiKey: "OPENAI_API_KEY" },
  openrouter: { apiKey: "OPENROUTER_API_KEY" },
  cloudflare: { accountId: "CLOUDFLARE_ACCOUNT_ID", apiKey: "CLOUDFLARE_API_TOKEN" }
} satisfies Record<ModelProvider, Record<string, string>>

/** The values of the environment variables named, each redacted, failing with the ones that are unset or empty. */
export const read: <K extends string>(
  names: Record<K, string>
) => Effect.Effect<Record<K, Redacted.Redacted>, CredentialsError> = Effect.fnUntraced(function* (
  names: Record<string, string>
) {
  const found = yield* Effect.all(
    Record.map(names, (name) => Config.NonEmptyString(name).pipe(Config.map(Redacted.make))),
    { concurrency: "unbounded", mode: "result" }
  )
  const missing = pipe(
    found,
    Record.getFailures,
    Record.keys,
    Array.map((key) => names[key]!)
  )
  if (Array.isReadonlyArrayNonEmpty(missing)) {
    return yield* CredentialsError.make({ variables: missing })
  }
  return Record.getSuccesses(found)
})
