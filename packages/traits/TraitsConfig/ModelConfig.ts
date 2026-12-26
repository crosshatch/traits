import { Schema as S } from "effect"

import { ModelReferenceFromString } from "../Provider/index.ts"

export type ModelConfig = typeof ModelConfig.Type
export const ModelConfig = S.Struct({
  /** The model that matches subjects and assesses assertions. */
  decision: ModelReferenceFromString.annotateKey({
    description: "The model that matches subjects and assesses assertions, written as provider/model."
  }),
  /** The model that embeds text. Nothing embeds with it yet. */
  embedding: ModelReferenceFromString.annotateKey({
    description: "The model that embeds text, written as provider/model. Nothing embeds with it yet."
  }).pipe(S.optionalKey)
})
