---
name: domain-specific-parsing-errors
subject: Recoverable custom domain errors and parsing failures at parsing
  boundaries in TypeScript or TSX. Excludes parsing failures already represented
  by SchemaError from input-schema validation.
assertion: At parsing boundaries with recoverable domain-specific failures, use
  schema-backed tagged errors rather than Effect.try's generic UnknownError.
  Give distinct custom domain failure situations separate tags instead of a
  catch-all error distinguished only by reason strings. Include only actionable
  client context, such as an affected ID, path, source position, or limit;
  preserve the original cause where available without copying full inputs or
  adding unrelated or redundant fields. Retain SchemaError for input-schema
  validation failures, and do not wrap unrelated built-in operational errors
  merely for consistency.
purpose: Give callers meaningful recovery choices and actionable diagnostics
  without losing the original failure cause.
---
```diff
-const parsed = Effect.try(() => parseDocument(text))
+const parsed = Effect.try({ try: () => parseDocument(text), catch: (cause) => InvalidDocument.make({ path, cause }) })
```
