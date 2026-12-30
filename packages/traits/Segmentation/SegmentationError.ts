import * as Cause from "effect/Cause"
import * as CliError from "effect/cli/CliError"
import * as S from "effect/Schema"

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
