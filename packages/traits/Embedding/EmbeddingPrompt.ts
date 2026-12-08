import { Context, Effect, pipe } from "effect"
import { EmbeddingModel } from "effect/ai"

/** A document as it is given to `EmbeddingPrompt.prompt`. */
export interface DocumentEmbeddingInput {
  readonly title?: string | undefined
  readonly text: string
}

/**
 * How text is phrased for the embedding model in use. Models trained with prompts embed text best when it is phrased
 * as it was in training, so the model's layer provides this alongside its `EmbeddingModel`.
 */
export class EmbeddingPrompt extends Context.Service<
  EmbeddingPrompt,
  {
    /** The text to embed for a document. */
    readonly prompt: (document: DocumentEmbeddingInput) => string
  }
>()("traits/Embedding/EmbeddingPrompt") {}

/** Embeds a document, phrased as the model in use expects. */
export const embedDocument = Effect.fn("Embedding.embedDocument")(function* (document: DocumentEmbeddingInput) {
  const prompt = yield* EmbeddingPrompt
  const model = yield* EmbeddingModel.EmbeddingModel
  return yield* pipe(
    document,
    prompt.prompt,
    model.embed,
    Effect.map((v) => v.vector)
  )
})
