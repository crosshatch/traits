import { Context, Effect, flow, Layer } from "effect"

import { EmbeddingPrompt } from "./EmbeddingPrompt.ts"

/**
 * What tells one way of embedding text apart from every other: the model, its weights, the dimensions kept, and how text
 * is phrased for it. Vectors can be compared only when they were made the same way, so the model's layer provides this
 * alongside its `EmbeddingModel`, for an index to keep with its vectors and to be made again when it differs.
 */
export class EmbeddingIdentity extends Context.Service<EmbeddingIdentity, string>()(
  "traits/Embedding/EmbeddingIdentity"
) {}

/**
 * The `EmbeddingIdentity` of a model, its weights, the dimensions kept and its prompt as it is written: it differs
 * whenever any of them does.
 */
export const make = (options: { readonly model: string; readonly dtype: string; readonly dimensions: number }) =>
  EmbeddingPrompt.pipe(
    Effect.map(
      (v) =>
        `${options.model} ${options.dtype} ${options.dimensions} | ${v.prompt({ title: "{title}", text: "{text}" })}`
    )
  )

export const layer = flow(make, Layer.effect(EmbeddingIdentity))
