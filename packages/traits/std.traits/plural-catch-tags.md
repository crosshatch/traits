---
name: plural-catch-tags
path: "**/*.{ts,tsx,mts,cts}"
content: \.catchTag\(
subject: Recovery from tagged errors with catchTag or catchTags of an Effect module such as Effect, Stream or Layer.
assertion: Use catchTags with an object of handlers, even for a single tag. Use catchTag only where the module has no catchTags, as with Layer.
purpose: Keep tagged-error recovery in one form that takes further tags without restructuring.
---

```diff
-Effect.catchTag("QuitError", () => Effect.interrupt)
+Effect.catchTags({ QuitError: () => Effect.interrupt })
```
