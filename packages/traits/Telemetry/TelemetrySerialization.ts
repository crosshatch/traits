import { Array, Effect, Layer, pipe } from "effect"
import { OtlpSerialization, type OtlpTracer } from "effect/observability"

import * as TelemetryConstants from "./TelemetryConstants.ts"

const attributes = new Set([
  TelemetryConstants.DecisionsCount,
  TelemetryConstants.DecisionsRequests,
  TelemetryConstants.DecisionsInputTokens,
  TelemetryConstants.DecisionsOutputTokens,
  TelemetryConstants.DecisionsUnpricedRequests,
  TelemetryConstants.DecisionsCost,
  TelemetryConstants.TraitsReflectLabel,
  TelemetryConstants.TraitsReflectProbability,
  TelemetryConstants.TraitsReflectDecision,
  TelemetryConstants.TraitsFixViolations,
  TelemetryConstants.TraitsFixInconclusives,
  TelemetryConstants.TraitsLoop,
  TelemetryConstants.TraitsConfirm,
  TelemetryConstants.TraitsStopReason,
  TelemetryConstants.TraitsViolationsBefore,
  TelemetryConstants.TraitsViolationsAfter,
  TelemetryConstants.TraitsFixPass,
  TelemetryConstants.TraitsAssessmentsCached,
  TelemetryConstants.TraitsAssessmentsCompleted,
  TelemetryConstants.TraitsAssessmentsIncomplete,
  TelemetryConstants.TraitsAgentName,
  TelemetryConstants.TraitsAgentPermission,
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

/**
 * Serializes traces as JSON once they are reduced to what may leave the machine. The attributes listed here survive, a
 * failure keeps the name of its error and loses its message and stack, and every other event and every link is dropped.
 */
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
              spans: Array.map(scope.spans, (span) => ({
                ...span,
                attributes: Array.filter(span.attributes, ({ key }) => attributes.has(key)),
                events: pipe(
                  span.events,
                  Array.filter(({ name }) => name === TelemetryConstants.ExceptionEvent),
                  Array.map((event) => ({
                    ...event,
                    attributes: Array.filter(event.attributes, ({ key }) => key === TelemetryConstants.ExceptionType)
                  }))
                ),
                status: { code: span.status.code },
                links: []
              }))
            }))
          }))
        })
    })
  )
).pipe(Layer.provide(OtlpSerialization.layerJson))
