---
name: precise-satisfies-record-value-types
path: "**/*.{ts,tsx,mts,cts}"
content: satisfies\s+(?:Readonly<\s*)?Record<
subject: Lookup tables constrained with `satisfies Record<Key, Value>` to make sure every key is covered.
assertion: The `Value` type argument gives the shape every entry must have, such as a function signature with its parameter and return types. It is not `unknown`, `any` or another type loose enough that any entry would pass.
purpose: Check each entry's signature as well as key coverage, so an entry with the wrong parameters or return type fails where it is defined and not where the table is used.
---

```diff
 const layers = {
   openai: Effect.fn("DecisionModel.openai")(function* (model: string) { /* … */ }),
   cloudflare: Effect.fn("DecisionModel.cloudflare")(function* (model: string) { /* … */ })
-} satisfies Record<ModelProvider, unknown>
+} satisfies Record<ModelProvider, (model: string) => Effect.Effect<Layer.Layer<DecisionModel.DecisionModel>>>
```
