---
name: effectful-schema-construction-from-external-values
path: packages/traits/**/*.ts
content: \.make(?:Effect)?\(
subject: Effect Schema construction from external inputs (database rows, provider responses, files, environment) or computed values that may violate the target constraints, such as a sum of valid operands or a computed hash. Include external values that earlier checks in the same code already make valid. Exclude constants and literals.
assertion: Validate the value with `S.decodeEffect(Schema)` on its encoded form, which checks nested fields in one pass and fails with `SchemaError`. Use `makeEffect` only when the call relies on constructor defaults (`S.withConstructorDefault`) or the value at hand is in a decoded form that differs from the encoded one, such as a Date, Option or class instance in a transforming schema. Never use the synchronous `make` for these values.
purpose: Keep validation failures typed in the Effect error channel when external data is malformed or arithmetic exceeds the schema's range, with one validation pass and one error type instead of per-field constructors and manual error mapping.
---

```diff
-return yield* Digest.makeEffect(hex).pipe(Effect.mapError((issue) => new S.SchemaError(issue)))
+return yield* pipe(hex, S.decodeEffect(Digest))
```

`makeEffect` stays where omitted fields take constructor defaults, as in `DecisionSpend.makeEffect({ requests: 1, tokens })`.
