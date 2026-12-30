import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Tracer from "effect/Tracer"

export const make = () => {
  const spans: Array<Tracer.NativeSpan> = []
  const tracer = Tracer.make({
    span(options) {
      const span = new Tracer.NativeSpan(options)
      spans.push(span)
      return span
    }
  })
  const attributes = (name: string) =>
    Option.getOrUndefined(Array.findLast(spans, (span) => span.name === name))?.attributes
  return { tracer, attributes, spans }
}
