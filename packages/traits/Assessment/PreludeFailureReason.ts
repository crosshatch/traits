import { type Cause, Schema as S } from "effect"

import { type AgentError, AgentErrorReason } from "../Agent/AgentError.ts"
import { AgentPermission } from "../TraitsConfig/AgentConfig.ts"

/** Report only structured facts. Commands, diagnostics and error messages can contain private input. */
export type PreludeFailureReason = typeof PreludeFailureReason.Type
export const PreludeFailureReason = S.TaggedUnion({
  NotConfigured: { permission: AgentPermission },
  ProcessFailed: { platformError: S.String },
  NonZeroExit: { exitCode: S.Int },
  EmptyReply: {},
  Timeout: {}
})

export const fromError = (error: AgentError | Cause.TimeoutError): PreludeFailureReason => {
  if (error._tag === "TimeoutError") {
    return PreludeFailureReason.cases.Timeout.make({})
  }
  return AgentErrorReason.match(error.reason, {
    NotConfigured: ({ permission }) => PreludeFailureReason.cases.NotConfigured.make({ permission }),
    ProcessFailed: ({ cause }) => PreludeFailureReason.cases.ProcessFailed.make({ platformError: cause.reason._tag }),
    NonZeroExit: ({ exitCode }) => PreludeFailureReason.cases.NonZeroExit.make({ exitCode }),
    EmptyReply: () => PreludeFailureReason.cases.EmptyReply.make({})
  })
}

export const render = (reason: PreludeFailureReason): string =>
  PreludeFailureReason.match(reason, {
    NotConfigured: ({ permission }) =>
      `No agent configured for ${permission}. Configure an agent with ${permission} access in traits.json.`,
    ProcessFailed: ({ platformError }) => `Agent process failed (${platformError}).`,
    NonZeroExit: ({ exitCode }) => `Agent exited with code ${exitCode}.`,
    EmptyReply: () => "Agent returned an empty reply.",
    Timeout: () => "Agent timed out."
  })
