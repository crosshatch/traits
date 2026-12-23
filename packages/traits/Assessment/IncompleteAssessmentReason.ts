import { Duration, Match, Option, pipe, Schema as S } from "effect"
import type { AiError } from "effect/ai"

import * as Format from "../util/Format.ts"
import * as PreludeFailureReason from "./PreludeFailureReason.ts"

/** Operational causes identified locally, without requesting an explanation from the model. */
export type IncompleteAssessmentReason = typeof IncompleteAssessmentReason.Type
export const IncompleteAssessmentReason = S.TaggedUnion({
  AllowanceExhausted: {},
  ModelUnavailable: {},
  ModelTimeout: {},
  InvalidModelResponse: {},
  AmbiguousTrait: {},
  EvidenceUnavailable: { reason: S.Literals(["Unsupported", "Unresolved", "Truncated"]) },
  PreludeFailed: { reason: PreludeFailureReason.PreludeFailureReason },
  RateLimitError: { retryAfterSeconds: S.Int.check(S.isGreaterThanOrEqualTo(0)).pipe(S.optionalKey) },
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
  const decode = S.decodeUnknownOption(IncompleteAssessmentReason)
  return pipe(
    _tag === "RateLimitError" && reason.retryAfter !== undefined
      ? decode({ _tag, retryAfterSeconds: Math.ceil(Duration.toSeconds(reason.retryAfter)) })
      : Option.none(),
    Option.orElse(() => decode({ _tag })),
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
        `The decision model's provider ${
          retryAfterSeconds === undefined
            ? "is limiting the rate of requests. Lower concurrency in traits.json if this persists."
            : `rate-limited the request. Retry in ${Format.pluralize(retryAfterSeconds, "second")}.`
        }`,
      ContentPolicyError: () => "The provider rejected the request under its content policy.",
      InvalidUserInputError: () => "The provider rejected the input. Check the file and trait before retrying.",
      UnsupportedSchemaError: () => "The decision model does not support the requested response schema.",
      InvalidRequestError: () =>
        "The decision model's provider rejected the request. Check the input and configured model before retrying.",
      ModelTimeout: () => "The decision model timed out.",
      StructuredOutputError: () => "The decision model's output did not match the requested schema.",
      InvalidOutputError: () => "The decision model returned unusable output.",
      AmbiguousTrait: () => "The trait wording is ambiguous even with additional evidence.",
      EvidenceUnavailable: ({ reason }) =>
        ({
          Unsupported: "The available retrieval strategies cannot establish the required fact.",
          Unresolved: "The required workspace evidence could not be resolved.",
          Truncated: "The required workspace evidence exceeded a retrieval limit."
        })[reason],
      PreludeFailed: ({ reason }) =>
        `The agent could not complete the trait prelude. ${PreludeFailureReason.render(reason)}`
    })
  )
