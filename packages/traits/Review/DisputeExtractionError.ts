import { Match, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

export type DisputeExtractionErrorReason = typeof DisputeExtractionErrorReason.Type
export const DisputeExtractionErrorReason = S.TaggedUnion({
  ReplyTooLarge: {},
  NoEvidence: {},
  InvalidResponse: {},
  AmbiguousEvidence: {},
  ConflictingIds: {}
})

export class DisputeExtractionError extends S.TaggedError<DisputeExtractionError>()("DisputeExtractionError", {
  reason: DisputeExtractionErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 2

  override get [CliError.userMessage]() {
    return this.message
  }

  override get message() {
    return Match.value(this.reason).pipe(
      Match.tagsExhaustive({
        ReplyTooLarge: () => "Agent reply exceeds the dispute extraction limit.",
        NoEvidence: () => "No usable lines in the agent reply.",
        InvalidResponse: () => "Invalid dispute extraction response.",
        AmbiguousEvidence: () => "Ambiguous dispute evidence.",
        ConflictingIds: () => "Conflicting finding IDs in dispute evidence."
      })
    )
  }
}
