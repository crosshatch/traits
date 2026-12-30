import * as CliError from "effect/cli/CliError"
import * as PlatformError from "effect/PlatformError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

/** Why an agent run failed. */
export type AgentErrorReason = typeof AgentErrorReason.Type
export const AgentErrorReason = S.TaggedUnion({
  NotConfigured: {},
  ProcessFailed: { command: S.String, cause: S.instanceOf(PlatformError.PlatformError) },
  NonZeroExit: { exitCode: S.Int, diagnostics: S.String },
  EmptyReply: {}
})

export class AgentError extends S.TaggedError<AgentError, { readonly brand: unique symbol }>()("AgentError", {
  reason: AgentErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return AgentErrorReason.match(this.reason, {
      NotConfigured: () => "No agent is configured. Set agent in traits.json.",
      ProcessFailed: (processFailed) => `Could not run agent ${processFailed.command}. ${processFailed.cause.message}`,
      NonZeroExit: (nonZeroExit) => `Agent exited with code ${nonZeroExit.exitCode}.`,
      EmptyReply: () => "Agent returned an empty reply."
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
