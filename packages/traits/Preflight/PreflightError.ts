import * as Array from "effect/Array"
import * as CliError from "effect/cli/CliError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { describe, PreflightIssue } from "./PreflightIssue.ts"

/** The project's setup has to be fixed before Traits can run. The message says how, for an agent to act on. */
export class PreflightError extends S.TaggedError<PreflightError, { readonly brand: unique symbol }>()(
  "PreflightError",
  {
    issues: S.NonEmptyArray(PreflightIssue)
  }
) {
  override readonly [Runtime.errorExitCode] = 3
  override get message() {
    return Array.join(Array.map(this.issues, describe), "\n\n")
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
