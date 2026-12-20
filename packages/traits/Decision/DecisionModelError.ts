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
  model: TraitsConfig.DecisionModel,
  cause: S.Defect(),
  problem: S.Literals(["Credits", "Credentials", "Model"]),
  detail: S.String.annotateKey({ description: "What the provider said." })
}) {
  /** The failure to stop the run for, when the provider's answer is one that no other request would escape. */
  static fromAiError(cause: AiError.AiError, model: TraitsConfig.DecisionModel) {
    const { reason } = cause
    const found = problem(reason)
    return found === undefined
      ? undefined
      : DecisionModelError.make({
          cause,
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
    const names: Readonly<Record<string, string>> = DecisionModel.variables[provider]
    const variables = Array.join(Record.values(names), ", ")
    const fix = {
      Credits: `The account that ${variables} belongs to has run out of credits with ${provider}, or has reached its spending limit there. This is the provider's own balance, separate from the Traits allowance, and neither you nor Traits can raise it. Tell the user now, and ask them to add credits or raise the limit with ${provider}. Nothing else has to change: evaluate again once they have.`,
      Credentials: `${provider} rejected the credentials read from ${variables}. Tell the user now, and ask them to replace the values in the environment Traits is started from, without sharing them with you, and to confirm that the credentials may use ${model}. If Traits runs as an MCP server, ask them to restart it afterwards, since the running server keeps the environment it was started with.`,
      Model: `${provider} found nothing to answer the request, which usually means it does not serve ${model}, the decision model named in ${TraitsConfig.filename}. Check the model ID against the provider's own list and correct models.decision, asking the user which model they want if you cannot tell.`
    }[this.problem]
    return `${fix} Checks that finished before this are saved, and the rest were not run, so this is not a clean result.\n\n${provider} said: ${this.detail}`
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
