import type { DataType } from "@huggingface/transformers"
import { Layer } from "effect"

import { EmbeddingPrompt } from "./EmbeddingPrompt.ts"
import * as TransformersEmbedding from "./TransformersEmbedding.ts"

/** How EmbeddingGemma was trained to read a document: by its title, or `none`, and its text. */
export const documentPrompt = ({ title, text }: { readonly title?: string | undefined; readonly text: string }) =>
  `title: ${title ?? "none"} | text: ${text}`

/** EmbeddingGemma's prompt. */
export const prompt = EmbeddingPrompt.of({ prompt: documentPrompt })

/** EmbeddingGemma 2, as published for transformers. */
export const model = "onnx-community/embeddinggemma-2-ONNX" as const

export const dtype = "q4" as const satisfies DataType

/**
 * EmbeddingGemma 2 in `q4`, run locally with transformers: provides `EmbeddingModel`, its `Dimensions`, EmbeddingGemma's
 * `EmbeddingPrompt`, and the `EmbeddingIdentity` of the three together.
 */
export const layer = TransformersEmbedding.layer({ model, dtype }).pipe(
  Layer.provide(Layer.succeed(EmbeddingPrompt, prompt))
)
