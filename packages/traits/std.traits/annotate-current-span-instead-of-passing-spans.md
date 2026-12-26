---
name: annotate-current-span-instead-of-passing-spans
path: "**/*.{ts,tsx,mts,cts}"
content: Tracer\.(?:Any)?Span\b|currentSpan
subject: Effect functions that annotate tracing spans.
assertion: When targeting the current span, use Effect.annotateCurrentSpan or Effect.currentSpan in the function. Pass a span explicitly only when the intended target differs from the current span, such as a parent span during a nested operation.
purpose: Use Effect’s context propagation to keep tracing parameters out of function signatures while attaching data to the intended span.
---
