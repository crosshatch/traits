import type * as AiError from "effect/ai/AiError"
import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Match from "effect/Match"
import * as Record from "effect/Record"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import * as Credentials from "./Credentials.ts"
import { ModelReference } from "./ModelReference.ts"
import { ModelRole } from "./ModelRole.ts"

const problem = Match.type<AiError.AiErrorReason>().pipe(
  Match.withReturnType<ProviderError["problem"] | undefined>(),
  Match.when({ http: { response: { status: 402 } } }, () => "Credits"),
  Match.tags({
    QuotaExhaustedError: () => "Credits",
    AuthenticationError: () => "Credentials",
    InvalidRequestError: (invalidRequestError) =>
      invalidRequestError.http?.response?.status === 404 ? "Model" : undefined
  }),
  Match.orElse(() => undefined)
)

/** A model's provider turns every request away until the user fixes something only they can. The message says what, for an agent to pass on. */
export class ProviderError extends S.TaggedError<ProviderError, { readonly brand: unique symbol }>()("ProviderError", {
  role: ModelRole,
  model: ModelReference,
  cause: S.Defect(),
  problem: S.Literals(["Credits", "Credentials", "Model"]),
  detail: S.String.annotateKey({ description: "What the provider said." })
}) {
  /** The failure to stop the run for, when the provider's answer is one that no other request would escape. */
  static fromAiError(
    cause: AiError.AiError,
    { role, model }: { readonly role: ModelRole; readonly model: ModelReference }
  ) {
    const { reason } = cause
    const found = problem(reason)
    return found === undefined
      ? undefined
      : ProviderError.make({
          cause,
          role,
          model,
          problem: found,
          detail:
            ("description" in reason ? reason.description : undefined) ??
            ("http" in reason ? reason.http?.body : undefined) ??
            reason.message
        })
  }

  override readonly [Runtime.errorExitCode] = 3
  override get message() {
    const { provider, model } = this.model
    const names: Readonly<Record<string, string>> = Credentials.variables[provider]
    const variables = Array.join(Record.values(names), ", ")
    const fix = {
      Credits: `The account that ${variables} belongs to has run out of credits with ${provider}, or has reached its spending limit there. This is the provider's own balance, and neither you nor Traits can raise it. Tell the user now, and ask them to add credits or raise the limit with ${provider}. Nothing else has to change: check again once they have.`,
      Credentials: `${provider} rejected the credentials read from ${variables}. Tell the user now, and ask them to replace the values where they are set, which is the environment Traits is started from or else a .env file, without sharing them with you, and to confirm that the credentials may use ${model}. If Traits runs as an MCP server, ask them to restart it afterwards, since the running server keeps the environment it was started with.`,
      Model: `${provider} found nothing to answer the request, which usually means it does not serve ${model}, the ${this.role} model named in traits.json. Check the model ID against the provider's own list and correct models.${this.role}, asking the user which model they want if you cannot tell.`
    }[this.problem]
    return `${fix} What finished before this is saved, and the rest was not run, so this is not a clean result.\n\n${provider} said: ${this.detail}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
