import { Array, Schema as S, String } from "effect"
import { CliError } from "effect/cli"

export class ProcessError extends S.TaggedError<ProcessError>()("ProcessError", {
  executable: S.String,
  args: S.Array(S.String),
  exitCode: S.Int,
  stderr: S.String
}) {
  override get message() {
    const command = Array.join([this.executable, ...this.args], " ")
    const detail = String.trim(this.stderr)
    return `\`${command}\` exited with code ${this.exitCode}${String.isNonEmpty(detail) ? `: ${detail}` : ""}`
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}
