import { Cause, Duration, PlatformError, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { WorkspacePath } from "../schema/WorkspacePath.ts"
import { AgentPermission } from "../TraitsConfig/AgentConfig.ts"

export type AgentErrorReason = typeof AgentErrorReason.Type
export const AgentErrorReason = S.TaggedUnion({
  NotConfigured: { permission: AgentPermission },
  ProcessFailed: { command: S.String, cause: S.instanceOf(PlatformError.PlatformError) },
  NonZeroExit: { exitCode: S.Int, diagnostics: S.String },
  EmptyReply: {},
  TimedOut: { command: S.String, timeout: S.Duration, cause: S.instanceOf(Cause.TimeoutError) },
  TraitDefinitionsChanged: {},
  InvalidRefinements: {},
  UnexpectedRefinement: { trait: WorkspacePath }
})

export class AgentError extends S.TaggedError<AgentError>()("AgentError", { reason: AgentErrorReason }) {
  override readonly [Runtime.errorExitCode] = 2

  override get message() {
    return AgentErrorReason.match(this.reason, {
      NotConfigured: ({ permission }) =>
        `No agent configured for ${permission}. Configure an agent with ${permission} access in traits.json.`,
      ProcessFailed: ({ command, cause }) => `Could not run agent ${command}. ${cause.message}`,
      NonZeroExit: ({ exitCode }) => `Agent exited with code ${exitCode}.`,
      EmptyReply: () => "Agent returned an empty reply.",
      TimedOut: ({ command, timeout }) => `Agent ${command} timed out after ${Duration.format(timeout)}.`,
      TraitDefinitionsChanged: () => "Trait definitions changed while preparing refinements. Review the edits.",
      InvalidRefinements: () => "Expected a JSON array of trait refinements with a reason for each change.",
      UnexpectedRefinement: ({ trait }) => `Unexpected refinement for ${trait}. Only clarify uncertain wording once.`
    })
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
