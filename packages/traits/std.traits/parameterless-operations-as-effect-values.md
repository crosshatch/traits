---
name: parameterless-operations-as-effect-values
path: "**/*.{ts,tsx,mts,cts}"
content:
  - Effect\.fn(?:Untraced)?(?:\([^)]*\))?\(\s*function\*\s*\(\s*\)
  - =\s*\(\s*\)\s*(?::[^=]+)?=>
subject: "TypeScript operations that take no parameters and only build an Effect, at module level or bound locally inside a function: Effect.fn generators with an empty parameter list and parameterless arrow functions whose result is an Effect, such as a query builder that gets yielded. Exclude functions that an API requires to be functions, such as callbacks, handlers, test bodies and members of a typed interface."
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

```diff
-const find = () => db.select({ id: T.models.id }).from(T.models).where(/* … */)
-const [saved] = yield* find()
+const find = db.select({ id: T.models.id }).from(T.models).where(/* … */)
+const [saved] = yield* find
```
