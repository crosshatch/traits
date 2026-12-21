---
name: effectful-schema-construction-from-external-values
path: packages/traits/**/*.ts
content: \.make\(
subject:
  Effect Schema construction from external inputs (database rows, provider
  responses, files, environment) or computed values that may violate the target
  constraints. Valid operands can produce an unsafe sum. Exclude constants and
  values already guaranteed to satisfy the target constraints.
assertion:
  Use `makeEffect` for each constructor, including nested branded fields. Handle
  validation failures through the Effect error channel.
purpose:
  Keep validation failures typed when external data is malformed or arithmetic
  exceeds the schema's range.
---

```diff
-const total = TokenCount.make(a.input + b.input)
+const total = yield* TokenCount.makeEffect(a.input + b.input)
```
