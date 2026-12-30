import * as CliError from "effect/cli/CliError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

import { WorkspacePath } from "../schema/index.ts"

/** The trait file no longer holds the definition the ruling was given on, so the ruling is not recorded. */
export class StaleRulingError extends S.TaggedError<StaleRulingError, { readonly brand: unique symbol }>()(
  "StaleRulingError",
  {
    path: WorkspacePath.annotateKey({ description: "The workspace-relative path of the trait file." })
  }
) {
  override get message() {
    return `${this.path} has changed since it was reviewed. Review it again before giving a ruling.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }

  override readonly [Runtime.errorExitCode] = 3
}
