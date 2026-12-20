import { Runtime, Schema as S } from "effect"
import { McpSchema } from "effect/ai"
import { CliError } from "effect/cli"

export const AllowanceErrorReason = S.TaggedUnion({
  NotSet: {},
  Exhausted: {},
  TooLarge: {},
  PromptFailed: { cause: McpSchema.ElicitationDeclined }
})

export class AllowanceError extends S.TaggedError<AllowanceError>()("AllowanceError", {
  reason: AllowanceErrorReason
}) {
  override get [Runtime.errorExitCode]() {
    return this.reason._tag === "Exhausted" ? 2 : 3
  }

  override get message() {
    return AllowanceErrorReason.match(this.reason, {
      NotSet: () =>
        "No decision model allowance is set for this checkout. Pass --allowance with a weekly token count, such as --allowance 2m.",
      Exhausted: () => "The decision model allowance was exhausted.",
      TooLarge: () => "The allowance is too large.",
      PromptFailed: () =>
        "The MCP client could not display or complete the allowance prompt. Check that it supports form elicitation."
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
