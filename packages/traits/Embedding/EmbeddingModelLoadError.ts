import { Schema as S } from "effect"

export class EmbeddingModelLoadError extends S.TaggedError<EmbeddingModelLoadError>()("EmbeddingModelLoadError", {
  model: S.String,
  cause: S.Defect()
}) {
  override get message() {
    return `The embedding model ${this.model} could not be loaded.`
  }
}
