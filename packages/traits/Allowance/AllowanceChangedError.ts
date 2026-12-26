import { Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

export class AllowanceChangedError extends S.TaggedError<AllowanceChangedError, { readonly brand: unique symbol }>()(
  "AllowanceChangedError",
  {}
) {
  override readonly [Runtime.errorExitCode] = 3

  override get message() {
    return "The weekly allowance changed before your update was saved. Check the current limit with traits allowance status and retry."
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
