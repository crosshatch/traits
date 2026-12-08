import { pipeline, type DataType } from "@huggingface/transformers"
import { Array, Effect, Layer } from "effect"
import { AiError, EmbeddingModel } from "effect/ai"

import * as Vector from "../util/Vector.ts"
import * as EmbeddingIdentity from "./EmbeddingIdentity.ts"
import { EmbeddingModelLoadError } from "./EmbeddingModelLoadError.ts"
import { EmbeddingPrompt } from "./EmbeddingPrompt.ts"

export interface Options {
  /** The model to load from the Hub, or from transformers' cache. */
  readonly model: string
  /** The precision of the weights to load. */
  readonly dtype: DataType
}

/**
 * A feature-extraction model, run locally with transformers: provides `EmbeddingModel`, its `Dimensions`, the
 * `EmbeddingPrompt` it requires, and the `EmbeddingIdentity` of the three together. The model is loaded when the layer
 * is built, and released when its scope closes.
 */
export const layer = ({ model, dtype }: Options) =>
  Effect.gen(function* () {
    const prompt = yield* EmbeddingPrompt
    const extractor = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: () => pipeline("feature-extraction", model, { dtype }),
        catch: (cause) => EmbeddingModelLoadError.make({ model, cause })
      }),
      (extractor) => Effect.promise(() => extractor.dispose())
    )
    const embeddingModel = yield* EmbeddingModel.make({
      embedMany: Effect.fnUntraced(function* (v) {
        const output = yield* Effect.tryPromise({
          try: () =>
            extractor(v.inputs.slice(), {
              pooling: "mean",
              normalize: true
            }),
          catch: (cause) =>
            AiError.make({
              module: "TransformersEmbedding",
              method: "embedMany",
              reason: AiError.UnknownError.make({ description: cause instanceof Error ? cause.message : String(cause) })
            })
        })
        const vectors = yield* Vector.decodeList(output.tolist()).pipe(
          Effect.ensuring(Effect.sync(() => output.dispose())),
          Effect.mapError((error) =>
            AiError.make({
              module: "TransformersEmbedding",
              method: "embedMany",
              reason: AiError.InvalidOutputError.make({ description: error.message })
            })
          )
        )
        return { results: Array.map(vectors, (vector) => [...vector]), usage: { inputTokens: undefined } }
      })
    })
    const dimensions = yield* embeddingModel.embedMany([""]).pipe(
      Effect.mapBoth({
        onSuccess: (v) => v.embeddings[0]?.vector.length ?? 0,
        onFailure: (cause) => EmbeddingModelLoadError.make({ model, cause })
      })
    )
    return Layer.mergeAll(
      Layer.succeed(EmbeddingModel.EmbeddingModel, embeddingModel),
      Layer.succeed(EmbeddingModel.Dimensions, dimensions),
      EmbeddingIdentity.layer({ model, dtype, dimensions }),
      Layer.succeed(EmbeddingPrompt, prompt)
    )
  }).pipe(Layer.unwrap)
