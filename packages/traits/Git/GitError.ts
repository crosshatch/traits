import { Array, Schema as S, String } from "effect"
import { CliError } from "effect/cli"

export class GitError extends S.TaggedError<GitError>()("GitError", {
  args: S.Array(S.String),
  stderr: S.String
}) {
  override get message() {
    return `git \`${Array.join(this.args, " ")}\` failed: ${String.trim(this.stderr)}`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
