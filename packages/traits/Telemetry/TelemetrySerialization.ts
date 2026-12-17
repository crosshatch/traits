import { Array, Effect, Layer, pipe } from "effect"
import { OtlpSerialization, type OtlpTracer } from "effect/observability"

const attributes = new Set([
  "effect.fiber.interrupted",
  "http.request.method",
  "http.response.status_code",
  "gen_ai.provider.name",
  "gen_ai.operation.name",
  "gen_ai.output.type",
  "gen_ai.request.model",
  "gen_ai.response.model",
  "gen_ai.response.finish_reasons",
  "gen_ai.usage.input_tokens",
  "gen_ai.usage.output_tokens"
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
                  Array.filter(({ name }) => name === "exception"),
                  Array.map((event) => ({
                    ...event,
                    attributes: Array.filter(event.attributes, ({ key }) => key === "exception.type")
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
