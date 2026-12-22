---
name: parameterless-operations-as-effect-values
path: "**/*.{ts,tsx,mts,cts}"
content:
  - Effect\.fn(?:Untraced)?(?:\([^)]*\))?\(\s*function\*\s*\(\s*\)
  - =\s*\(\s*\)\s*(?::[^=]+)?=>\s*Effect\.
subject: Module-level TypeScript operations, exported or not, that take no parameters and only build an Effect. This includes Effect.fn generators with an empty parameter list and arrow functions with no parameters that return an Effect.
assertion: Define the operation as an Effect value, not as a function with no parameters that returns an Effect. Callers should yield the value directly instead of calling it. Keep the trace name by attaching Effect.withSpan with the name the Effect.fn had.
purpose: A function with no parameters adds a call that does nothing. An Effect value is already a lazy description that can be run again, so the simpler value type is enough.
---

```diff
-export const usage = Effect.fn("Database.Prune.usage")(function* () {
+export const usage = Effect.gen(function* () {
   /* … */
-})
+}).pipe(Effect.withSpan("Database.Prune.usage"))
```

```diff
-yield* Prune.usage()
+yield* Prune.usage
```
