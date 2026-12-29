import { Runtime, Schema as S, type SchemaIssue } from "effect"
import { McpSchema } from "effect/ai"
import { CliError } from "effect/cli"

import { ModelProvider } from "../Provider/index.ts"

export const AllowanceErrorReason = S.TaggedUnion({
  NotSet: {},
  Exhausted: {},
  Paused: {},
  /** The decision model's provider reports no prices, so the finite limit cannot cap its spending. */
  Uncapped: { provider: ModelProvider },
  TooLarge: { cause: S.instanceOf(S.SchemaError) },
  PromptFailed: { cause: McpSchema.ElicitationDeclined }
})

export class AllowanceError extends S.TaggedError<AllowanceError, { readonly brand: unique symbol }>()(
  "AllowanceError",
  {
    reason: AllowanceErrorReason
  }
) {
  override get [Runtime.errorExitCode]() {
    return this.reason._tag === "Exhausted" ? 2 : 3
  }

  override get message() {
    return AllowanceErrorReason.match(this.reason, {
      NotSet: () =>
        "No decision model allowance is set for this checkout. Pass --allowance with a weekly USD amount, such as --allowance 2.50.",
      Paused: () => "Paid MCP tools are paused. Ask the user before resuming Traits.",
      Exhausted: () => "The decision model allowance was exhausted.",
      Uncapped: (uncapped) =>
        `The ${uncapped.provider} provider reports no request prices, so a USD limit cannot cap its spending. Ask the user whether to continue without a limit. If they agree, run traits allowance set --usd -1. Otherwise set models.decision in traits.json to an openrouter model, whose prices are reported.`,
      TooLarge: () => "The allowance is too large.",
      PromptFailed: () =>
        "The MCP client could not display or complete the allowance prompt. Check that it supports form elicitation."
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}

export const promptFailed = (cause: McpSchema.ElicitationDeclined) =>
  AllowanceError.make({ reason: AllowanceErrorReason.cases.PromptFailed.make({ cause }) })

export const tooLarge = (issue: SchemaIssue.Issue) =>
  AllowanceError.make({ reason: AllowanceErrorReason.cases.TooLarge.make({ cause: new S.SchemaError(issue) }) })
