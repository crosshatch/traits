import { Schema as S, SchemaTransformation } from "effect"

const ModelId = S.String.check(
  S.isPattern(/^[^\s#]+$/u, { message: "Expected a model ID without whitespace or #." })
).annotate({ description: "The provider's model ID, which may include slashes." })

export type DecisionModelProvider = typeof DecisionModelProvider.Type
export const DecisionModelProvider = S.Literals(["openai", "openrouter", "cloudflare"])

const DecisionModelParts = S.TemplateLiteralParser([DecisionModelProvider, "/", S.String])

export type DecisionModel = typeof DecisionModel.Type
export const DecisionModel = S.Struct({
  provider: DecisionModelProvider,
  model: ModelId
})

export const sameDecisionModel = S.toEquivalence(DecisionModel)

export const DecisionModelFromString = DecisionModelParts.pipe(
  S.decodeTo(
    DecisionModel,
    SchemaTransformation.transform({
      decode: ([provider, , model]) => ({ provider, model }),
      encode: ({ provider, model }) => [provider, "/", model] as const
    })
  )
)

export type ModelConfig = typeof ModelConfig.Type
export const ModelConfig = S.Struct({
  /** The model that matches subjects and assesses assertions. */
  decision: DecisionModelFromString.annotateKey({
    description: "The model that matches subjects and assesses assertions, written as provider/model."
  })
})
