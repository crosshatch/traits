import { Match, Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

export type DismissalExtractionErrorReason = typeof DismissalExtractionErrorReason.Type
export const DismissalExtractionErrorReason = S.TaggedUnion({
  ReplyTooLarge: {},
  NoEvidence: {},
  InvalidResponse: {},
  AmbiguousEvidence: {},
  ConflictingIds: {}
})

export class DismissalExtractionError extends S.TaggedError<DismissalExtractionError>()("DismissalExtractionError", {
  reason: DismissalExtractionErrorReason
}) {
  override readonly [Runtime.errorExitCode] = 2

  override get [CliError.userMessage]() {
    return this.message
  }

  override get message() {
    return Match.value(this.reason).pipe(
      Match.tagsExhaustive({
        ReplyTooLarge: () => "Agent reply exceeds the dismissal extraction limit.",
        NoEvidence: () => "No usable lines in the agent reply.",
        InvalidResponse: () => "Invalid dismissal extraction response.",
        AmbiguousEvidence: () => "Ambiguous dismissal evidence.",
        ConflictingIds: () => "Conflicting finding IDs in dismissal evidence."
      })
    )
  }
}
