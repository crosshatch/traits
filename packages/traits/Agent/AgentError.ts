import { PlatformError, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { AgentPermission } from "../TraitsConfig/index.ts"

/** Why an agent run failed. */
export type AgentErrorReason = typeof AgentErrorReason.Type
export const AgentErrorReason = S.TaggedUnion({
  NotConfigured: { permission: AgentPermission },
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
      NotConfigured: ({ permission }) =>
        `No agent configured for ${permission}. Configure an agent with ${permission} access in traits.json.`,
      ProcessFailed: (processFailed) => `Could not run agent ${processFailed.command}. ${processFailed.cause.message}`,
      NonZeroExit: (nonZeroExit) => `Agent exited with code ${nonZeroExit.exitCode}.`,
      EmptyReply: () => "Agent returned an empty reply."
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
