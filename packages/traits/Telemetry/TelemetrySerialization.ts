import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as OtlpSerialization from "effect/observability/OtlpSerialization"
import type * as OtlpTracer from "effect/observability/OtlpTracer"

import * as StackTrace from "./StackTrace.ts"
import * as TelemetryConstants from "./TelemetryConstants.ts"

const attributes = new Set([
  TelemetryConstants.DecisionsCount,
  TelemetryConstants.DecisionsRequests,
  TelemetryConstants.DecisionsInputTokens,
  TelemetryConstants.DecisionsOutputTokens,
  TelemetryConstants.DecisionsUnpricedRequests,
  TelemetryConstants.DecisionsCost,
  TelemetryConstants.TraitsMcpClient,
  TelemetryConstants.TraitsReflectLabel,
  TelemetryConstants.TraitsReflectProbability,
  TelemetryConstants.TraitsReflectDecision,
  TelemetryConstants.TraitsReview,
  TelemetryConstants.TraitsSuspicionsBefore,
  TelemetryConstants.TraitsSuspicionsAfter,
  TelemetryConstants.TraitsAssessmentsCached,
  TelemetryConstants.TraitsAssessmentsCompleted,
  TelemetryConstants.TraitsAssessmentsIncomplete,
  TelemetryConstants.TraitsAgentName,
  TelemetryConstants.TraitsAgentSpawned,
  TelemetryConstants.TraitsAgentTimeoutMs,
  TelemetryConstants.TraitsAgentExitCode,
  TelemetryConstants.TraitsDismissalsCandidates,
  TelemetryConstants.TraitsDismissalsExtracted,
  TelemetryConstants.TraitsDismissalsAccepted,
  TelemetryConstants.TraitsDismissalsRejected,
  TelemetryConstants.EffectFiberInterrupted,
  TelemetryConstants.HttpRequestMethod,
  TelemetryConstants.HttpResponseStatusCode,
  TelemetryConstants.GenAiProviderName,
  TelemetryConstants.GenAiOperationName,
  TelemetryConstants.GenAiOutputType,
  TelemetryConstants.GenAiRequestModel,
  TelemetryConstants.GenAiResponseModel,
  TelemetryConstants.GenAiResponseFinishReasons,
  TelemetryConstants.GenAiUsageInputTokens,
  TelemetryConstants.GenAiUsageOutputTokens
])

const exceptionAttributes = new Set([
  TelemetryConstants.ExceptionType,
  TelemetryConstants.ExceptionStacktrace,
  TelemetryConstants.EffectErrorReason
])

const unreported = new Set(["sqlite", "JsonString.encode", "Digest.fromJson"])

/** Serializes traces as JSON reduced to what may leave the machine: the listed attributes, and the type and redacted stack trace of a failure. Steps too frequent to be worth reporting are left out. */
export const layer = Layer.effect(
  OtlpSerialization.OtlpSerialization,
  OtlpSerialization.OtlpSerialization.use((json) =>
    Effect.succeed({
      ...json,
      traces: (data: OtlpTracer.TraceData) =>
        json.traces({
          resourceSpans: Array.map(data.resourceSpans, ({ resource, scopeSpans }) => ({
            resource,
            scopeSpans: Array.map(scopeSpans, (scope) => ({
              ...scope,
              spans: pipe(
                scope.spans,
                Array.filter((span) => !unreported.has(span.name)),
                Array.map((span) => ({
                  ...span,
                  attributes: Array.filter(span.attributes, (attribute) => attributes.has(attribute.key)),
                  events: pipe(
                    span.events,
                    Array.filter((event) => event.name === TelemetryConstants.ExceptionEvent),
                    Array.map((event) => ({
                      ...event,
                      attributes: pipe(
                        event.attributes,
                        Array.filter((attribute) => exceptionAttributes.has(attribute.key)),
                        Array.map((attribute) =>
                          attribute.key === TelemetryConstants.ExceptionStacktrace
                            ? {
                                ...attribute,
                                value: { stringValue: StackTrace.redact(attribute.value.stringValue ?? "") }
                              }
                            : attribute
                        )
                      )
                    }))
                  ),
                  status: { code: span.status.code },
                  links: []
                }))
              )
            }))
          }))
        })
    })
  )
).pipe(Layer.provide(OtlpSerialization.layerJson))
