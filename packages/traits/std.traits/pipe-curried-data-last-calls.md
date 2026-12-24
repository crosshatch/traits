---
name: pipe-curried-data-last-calls
path: "**/*.{ts,tsx,mts,cts}"
content: \)\((?!function\b|["'`]|$)
subject: 'Immediate calls of a curried, data-last function in the form f(config)(value), such as JsonString.encode(Schema)(input) or Effect.provide(layer)(effect). Exclude curried calls that do not transform their second argument: Effect.fn("name")(function* () {}), class factories such as S.TaggedError<Self>()(tag, fields) and suite builders such as layer(services)(name, tests).'
assertion: Apply the configured function to the value through pipe(value, f(config)) or value.pipe(f(config)) rather than calling f(config)(value) inline. Assigning a partial application such as f(config) to a named constant for later reuse is fine. Keep the inline call for a type guard whose narrowing the surrounding code relies on, such as S.is(schema)(value) in a condition, because pipe returns a plain boolean.
purpose: Placing the data first and the transformation after it reads in evaluation order and matches how data-last functions are applied elsewhere in the codebase.
---

```diff
-const path = yield* JsonString.encode(WorkspacePath)(input.path)
+const path = yield* pipe(input.path, JsonString.encode(WorkspacePath))
```
