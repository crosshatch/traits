---
name: effectful-schema-construction-from-external-values
path: packages/traits/**/*.ts
content: \.make\(
subject: Effect Schema construction from external inputs (database rows, provider responses, files, environment) or computed values that may violate the target constraints. Valid operands can produce an unsafe sum. Include external values that earlier checks in the same code already make valid. Exclude constants and literals.
assertion: Use `makeEffect` for each constructor, including nested branded fields. Handle validation failures through the Effect error channel, even when earlier checks make them unreachable today.
purpose: Keep validation failures typed when external data is malformed or arithmetic exceeds the schema's range.
---

```diff
-const total = TokenCount.make(a.input + b.input)
+const total = yield* TokenCount.makeEffect(a.input + b.input)
```

Values read from a provider response stay effectful even after a guard has checked them:

```diff
-return DecisionSpend.make({ requests: 1, tokens: ProviderTokenCounts.make(usage) })
+const tokens = yield* ProviderTokenCounts.make(usage)
+return yield* DecisionSpend.makeEffect({ requests: 1, tokens })
```
