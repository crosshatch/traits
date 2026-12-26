import { Runtime, Schema as S, type SchemaIssue } from "effect"
import { McpSchema } from "effect/ai"
import { CliError } from "effect/cli"

export const AllowanceErrorReason = S.TaggedUnion({
  NotSet: {},
  MissingSetting: {},
  Exhausted: {},
  Paused: {},
  Unpriced: {},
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
      MissingSetting: () => "Specify --usd, --unpriced, or both.",
      NotSet: () =>
        "No decision model allowance is set for this checkout. Pass --allowance with a weekly USD amount, such as --allowance 2.50.",
      Paused: () => "Paid MCP tools are paused. Ask the user before resuming Traits.",
      Exhausted: () => "The decision model allowance was exhausted.",
      Unpriced: () =>
        "The provider omitted a request cost in the last seven days. Further requests are blocked because the USD balance is unknown. Check traits allowance status. Use traits allowance clear-unpriced to acknowledge current missing prices once, or --unpriced warn for future requests too. In MCP use setAllowance with configureUnpriced: true. Actual charges may then exceed the limit.",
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
