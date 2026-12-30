import * as CliError from "effect/cli/CliError"
import * as Runtime from "effect/Runtime"
import * as S from "effect/Schema"

/** The project configuration names no embedding model, and something needs one. */
export class EmbeddingUnconfiguredError extends S.TaggedError<
  EmbeddingUnconfiguredError,
  { readonly brand: unique symbol }
>()("EmbeddingUnconfiguredError", {}) {
  override readonly [Runtime.errorExitCode] = 3
  override get message() {
    return "No embedding model is configured. Set models.embedding in traits.json, written as provider/model, such as openrouter/qwen/qwen3-embedding-8b."
  }

  override get [CliError.userMessage]() {
    return this.message
  }
}
