import { Array, Schema as S } from "effect"
import { CliError } from "effect/cli"

export class TraitIntegrityError extends S.TaggedError<TraitIntegrityError>()("TraitIntegrityError", {
  problems: S.NonEmptyArray(S.String)
}) {
  override get message() {
    return `The traits' integrity is broken:\n${Array.join(
      Array.map(this.problems, (problem) => `– ${problem}`),
      "\n"
    )}`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
