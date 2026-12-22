---
name: effectful-schema-construction-from-external-values
path: packages/traits/**/*.ts
content: \.make\(
subject: Effect Schema construction from external inputs (database rows, provider responses, files, environment) or computed values that may violate the target constraints, such as a sum of valid operands. Include external values that earlier checks in the same code already make valid. Exclude constants and literals.
assertion: Use `makeEffect` for each constructor, including nested branded fields, so validation failures stay in the Effect error channel.
purpose: Keep validation failures typed when external data is malformed or arithmetic exceeds the schema's range.
---

```diff
-return DecisionSpend.make({ requests: 1, tokens: TokenCount.make(a.input + b.input) })
+const tokens = yield* TokenCount.makeEffect(a.input + b.input)
+return yield* DecisionSpend.makeEffect({ requests: 1, tokens })
```
