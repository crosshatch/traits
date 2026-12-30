import * as S from "effect/Schema"
import * as SchemaTransformation from "effect/SchemaTransformation"

import { ModelProvider } from "./ModelProvider.ts"

/** A model and the provider it is reached through. */
export type ModelReference = typeof ModelReference.Type
export const ModelReference = S.Struct({
  provider: ModelProvider,
  model: S.String.check(
    S.isPattern(/^[^\s#]+$/u, { message: "Expected a model ID without whitespace or #." })
  ).annotate({ description: "The provider's model ID, which may include slashes." })
})

export const sameModelReference = S.toEquivalence(ModelReference)

/** A model written as provider/model. */
export const ModelReferenceFromString = S.TemplateLiteralParser([ModelProvider, "/", S.String]).pipe(
  S.decodeTo(
    ModelReference,
    SchemaTransformation.transform({
      decode: ([provider, , model]) => ({ provider, model }),
      encode: (reference) => [reference.provider, "/", reference.model] as const
    })
  )
)
