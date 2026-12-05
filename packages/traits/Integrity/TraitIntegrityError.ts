import { Array, pipe, Schema as S, String } from "effect"
import { CliError } from "effect/cli"

export class TraitIntegrityError extends S.TaggedError<TraitIntegrityError>()("TraitIntegrityError", {
  problems: S.NonEmptyArray(S.String)
}) {
  override get message() {
    return pipe(
      this.problems,
      Array.map((problem) => `– ${problem}`),
      Array.join("\n"),
      String.concat("The traits' integrity is broken:\n")
    )
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
