import * as EmbeddingModel from "effect/ai/EmbeddingModel"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as String from "effect/String"

/** Embeds a text by which of the words it holds, and records the texts of each request. */
export const layer = (words: ReadonlyArray<string>, requests: Array<ReadonlyArray<string>>) =>
  Layer.effect(
    EmbeddingModel.EmbeddingModel,
    EmbeddingModel.make({
      embedMany: ({ inputs }) =>
        Effect.sync(() => {
          requests.push(inputs)
          return {
            results: Array.map(inputs, (text) => [
              0.01,
              ...Array.map(words, (word) => (String.includes(String.toLowerCase(text), word) ? 1 : 0))
            ]),
            usage: { inputTokens: undefined }
          }
        })
    })
  )
