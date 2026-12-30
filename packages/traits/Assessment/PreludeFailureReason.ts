import type * as Cause from "effect/Cause"
import * as S from "effect/Schema"

import { type AgentError, AgentErrorReason } from "../Agent/index.ts"

/** Report only structured facts. Commands, diagnostics and error messages can contain private input. */
export type PreludeFailureReason = typeof PreludeFailureReason.Type
export const PreludeFailureReason = S.TaggedUnion({
  NotConfigured: {},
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
    NotConfigured: () => PreludeFailureReason.cases.NotConfigured.make({}),
    ProcessFailed: (processFailed) =>
      PreludeFailureReason.cases.ProcessFailed.make({ platformError: processFailed.cause.reason._tag }),
    NonZeroExit: ({ exitCode }) => PreludeFailureReason.cases.NonZeroExit.make({ exitCode }),
    EmptyReply: () => PreludeFailureReason.cases.EmptyReply.make({})
  })
}

export const render = (reason: PreludeFailureReason): string =>
  PreludeFailureReason.match(reason, {
    NotConfigured: () => "No agent is configured. Set agent in traits.json.",
    ProcessFailed: (processFailed) => `Agent process failed (${processFailed.platformError}).`,
    NonZeroExit: (nonZeroExit) => `Agent exited with code ${nonZeroExit.exitCode}.`,
    EmptyReply: () => "Agent returned an empty reply.",
    Timeout: () => "Agent timed out."
  })
