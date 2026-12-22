import { Duration, Match, Option, pipe, Schema as S } from "effect"
import type { AiError } from "effect/ai"

import { NonNegativeInt } from "../schema/NonNegativeInt.ts"
import * as Format from "../util/Format.ts"
import * as PreludeFailureReason from "./PreludeFailureReason.ts"

/** Operational causes identified locally, without requesting an explanation from the model. */
export type IncompleteAssessmentReason = typeof IncompleteAssessmentReason.Type
export const IncompleteAssessmentReason = S.TaggedUnion({
  AllowanceExhausted: {},
  ModelUnavailable: {},
  ModelTimeout: {},
  InvalidModelResponse: {},
  PreludeFailed: { reason: PreludeFailureReason.PreludeFailureReason },
  RateLimitError: { retryAfterSeconds: NonNegativeInt.pipe(S.optionalKey) },
  NetworkError: {},
  InternalProviderError: {},
  InvalidRequestError: {},
  InvalidUserInputError: {},
  ContentPolicyError: {},
  UnsupportedSchemaError: {},
  InvalidResponseError: {},
  InvalidOutputError: {},
  StructuredOutputError: {},
  UnknownError: {}
})

/** Provider descriptions, HTTP details and metadata may contain source or credentials. */
export const fromAiReason = (reason: AiError.AiErrorReason): IncompleteAssessmentReason => {
  const { _tag } = reason
  if (_tag === "RateLimitError" && reason.retryAfter !== undefined) {
    const retryAfterSeconds = Math.ceil(Duration.toSeconds(reason.retryAfter))
    if (Number.isSafeInteger(retryAfterSeconds) && retryAfterSeconds >= 0)
      return IncompleteAssessmentReason.cases.RateLimitError.make({ retryAfterSeconds })
  }
  return pipe(
    { _tag },
    S.decodeUnknownOption(IncompleteAssessmentReason),
    Option.getOrElse(() => IncompleteAssessmentReason.cases.UnknownError.make({}))
  )
}

export const render = (reason: IncompleteAssessmentReason): string =>
  Match.value(reason).pipe(
    Match.tag("ModelUnavailable", "UnknownError", () => "The decision model is unavailable."),
    Match.tag("InvalidModelResponse", "InvalidResponseError", () => "The decision model returned an invalid response."),
    Match.tagsExhaustive({
      AllowanceExhausted: () => "The decision model allowance was exhausted.",
      NetworkError: () => "The request to the decision model failed. Check the network connection and provider URL.",
      InternalProviderError: () => "The decision model's provider encountered an internal error. Try again later.",
      RateLimitError: ({ retryAfterSeconds }) =>
        retryAfterSeconds === undefined
          ? "The decision model's provider is limiting the rate of requests. Lower concurrency in traits.json if this persists."
          : `The decision model's provider rate-limited the request. Retry in ${Format.pluralize(retryAfterSeconds, "second")}.`,
      ContentPolicyError: () => "The provider rejected the request under its content policy.",
      InvalidUserInputError: () => "The provider rejected the input. Check the file and trait before retrying.",
      UnsupportedSchemaError: () => "The decision model does not support the requested response schema.",
      InvalidRequestError: () =>
        "The decision model's provider rejected the request. Check the input and configured model before retrying.",
      ModelTimeout: () => "The decision model timed out.",
      StructuredOutputError: () => "The decision model's output did not match the requested schema.",
      InvalidOutputError: () => "The decision model returned unusable output.",
      PreludeFailed: ({ reason }) =>
        `The agent could not complete the trait prelude. ${PreludeFailureReason.render(reason)}`
    })
  )
