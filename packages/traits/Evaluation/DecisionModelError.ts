import { Array, Match, Record, Runtime, Schema as S } from "effect"
import type { AiError } from "effect/ai"
import { CliError } from "effect/cli"

import * as DecisionModel from "../DecisionModel.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"

const problem = Match.type<AiError.AiErrorReason>().pipe(
  Match.withReturnType<DecisionModelError["problem"] | undefined>(),
  Match.when({ http: { response: { status: 402 } } }, () => "Credits"),
  Match.tags({
    QuotaExhaustedError: () => "Credits",
    AuthenticationError: () => "Credentials",
    InvalidRequestError: ({ http }) => (http?.response?.status === 404 ? "Model" : undefined)
  }),
  Match.orElse(() => undefined)
)

/** The decision model's provider turns every request away until the user fixes something only they can. The message says what, for an agent to pass on. */
export class DecisionModelError extends S.TaggedError<DecisionModelError>()("DecisionModelError", {
  provider: TraitsConfig.DecisionModel.fields.provider,
  model: S.String,
  problem: S.Literals(["Credits", "Credentials", "Model"]),
  detail: S.String.annotateKey({ description: "What the provider said." })
}) {
  /** The failure to stop the run for, when the provider's answer is one that no other request would escape. */
  static fromAiError({ reason }: AiError.AiError, { provider, model }: TraitsConfig.DecisionModel) {
    const found = problem(reason)
    return found === undefined
      ? undefined
      : DecisionModelError.make({
          provider,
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
    const names: Readonly<Record<string, string>> = DecisionModel.variables[this.provider]
    const variables = Array.join(Record.values(names), ", ")
    const fix = {
      Credits: `The account that ${variables} belongs to has run out of credits with ${this.provider}, or has reached its spending limit there. This is the provider's own balance, separate from the Traits budget, and neither you nor Traits can raise it. Tell the user now, and ask them to add credits or raise the limit with ${this.provider}. Nothing else has to change: evaluate again once they have.`,
      Credentials: `${this.provider} rejected the credentials read from ${variables}. Tell the user now, and ask them to replace the values in the environment Traits is started from, without sharing them with you, and to confirm that the credentials may use ${this.model}. If Traits runs as an MCP server, ask them to restart it afterwards, since the running server keeps the environment it was started with.`,
      Model: `${this.provider} found nothing to answer the request, which usually means it does not serve ${this.model}, the decision model named in ${TraitsConfig.filename}. Check the model ID against the provider's own list and correct models.decision, asking the user which model they want if you cannot tell.`
    }[this.problem]
    return `${fix} Checks that finished before this are saved, and the rest were not run, so this is not a clean result.\n\n${this.provider} said: ${this.detail}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
