import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import * as S from "effect/Schema"

export class TraitResolutionError extends S.TaggedError<TraitResolutionError, { readonly brand: unique symbol }>()(
  "TraitResolutionError",
  {
    path: S.String,
    cause: S.Defect()
  }
) {
  override get message() {
    return `The trait at ${this.path} could not be resolved.`
  }

  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
