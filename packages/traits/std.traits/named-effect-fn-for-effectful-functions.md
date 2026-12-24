---
name: named-effect-fn-for-effectful-functions
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.gen\(
subject: TypeScript functions whose entire body returns Effect.gen, optionally wrapped in combinators. This covers exported, module-level and local functions, including generic ones and functions defined inside other functions. Exclude inline effects in test bodies, entry points and layer constructors. A function already written with Effect.fn or Effect.fnUntraced, and a parameterless Effect.gen bound to a constant, are out of scope.
assertion: Use a named Effect.fn("Module.name") with the generator. Pass trailing combinators as extra arguments so they still apply per call.
purpose: Give each call a named trace and stack while preserving resource lifetimes.
---

```diff
-export const make = (id: string) => Effect.gen(function* () { /* … */ }).pipe(Effect.scoped)
+export const make = Effect.fn("Example.make")(function* (id: string) { /* … */ }, Effect.scoped)
```

The same applies to a function defined inside another function:

```diff
-  const send = (entries: ReadonlyArray<Entry>) => Effect.gen(function* () { /* … */ }).pipe(retryRateLimited)
+  const send = Effect.fn("Batches.send")(function* (entries: ReadonlyArray<Entry>) { /* … */ }, retryRateLimited)
```
