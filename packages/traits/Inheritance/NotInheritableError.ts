import { Runtime, Schema as S } from "effect"
import { CliError } from "effect/cli"

import { WorkspacePath } from "../schema/index.ts"

/** The path is not that of a trait file from outside the project's own files, so no ruling on it is recorded. */
export class NotInheritableError extends S.TaggedError<NotInheritableError, { readonly brand: unique symbol }>()(
  "NotInheritableError",
  {
    path: WorkspacePath.annotateKey({ description: "The workspace-relative path the ruling named." })
  }
) {
  override get message() {
    return `${this.path} is not a trait from outside the project. Rulings are recorded only on trait files that Git does not list for the project and that disable does not cover.`
  }

  override get [CliError.userMessage]() {
    return this.message
  }

  override readonly [Runtime.errorExitCode] = 3
}
