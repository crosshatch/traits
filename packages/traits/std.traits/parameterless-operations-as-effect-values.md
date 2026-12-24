---
name: parameterless-operations-as-effect-values
path: "**/*.{ts,tsx,mts,cts}"
content:
  - Effect\.fn(?:Untraced)?(?:\([^)]*\))?\(\s*function\*\s*\(\s*\)
  - =\s*\(\s*\)\s*(?::[^=]+)?=>\s*Effect\.
subject: "Module-level TypeScript operations, exported or not, that take no parameters and only build an Effect: Effect.fn generators with an empty parameter list and parameterless arrow functions that return an Effect."
assertion: Define the operation as an Effect value that callers yield directly instead of calling. Keep the trace name by attaching Effect.withSpan with the name the Effect.fn had.
purpose: An Effect value is already lazy and can be run again, so a parameterless function only adds a call.
---

```diff
-export const usage = Effect.fn("Database.Prune.usage")(function* () {
+export const usage = Effect.gen(function* () {
   /* … */
-})
+}).pipe(Effect.withSpan("Database.Prune.usage"))

-yield* Prune.usage()
+yield* Prune.usage
```
