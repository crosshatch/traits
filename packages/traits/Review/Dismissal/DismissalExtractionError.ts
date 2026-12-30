import * as CliError from "effect/cli/CliError"
import * as Match from "effect/Match"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

/** Why dismissals could not be extracted from an agent's reply. */
export type ExtractionErrorReason = typeof ExtractionErrorReason.Type
export const ExtractionErrorReason = S.TaggedUnion({
  ReplyTooLarge: {},
  NoEvidence: {},
  InvalidResponse: {},
  AmbiguousEvidence: {}
})

export class DismissalExtractionError extends S.TaggedError<
  DismissalExtractionError,
  { readonly brand: unique symbol }
>()("DismissalExtractionError", {
  reason: ExtractionErrorReason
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
        AmbiguousEvidence: () => "Ambiguous dismissal evidence."
      })
    )
  }
}
