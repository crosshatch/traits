import { Schema as S, Cause } from "effect"
import { CliError } from "effect/cli"

export class SegmentationError extends S.TaggedError<SegmentationError, { readonly brand: unique symbol }>()(
  "SegmentationError",
  {
    path: S.String,
    cause: S.Defect()
  }
) {
  override get message() {
    return `${this.path} could not be segmented.`
  }

  override get [CliError.userMessage]() {
    return `${this.message} ${Cause.pretty(Cause.die(this.cause))}`
  }
}
