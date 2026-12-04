import { Array, Schema as S, String } from "effect"

export class GitError extends S.TaggedError<GitError>()("GitError", {
  args: S.Array(S.String),
  stderr: S.String
}) {
  override get message() {
    return `git \`${Array.join(this.args, " ")}\` failed: ${String.trim(this.stderr)}`
  }
}
