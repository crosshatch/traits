---
name: named-effect-fn-for-effectful-functions
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.gen\(
subject: TypeScript functions whose entire body returns Effect.gen, optionally wrapped in combinators, including generic functions and functions defined inside other functions. Exclude inline effects in test bodies, entry points and layer constructors, functions already written with Effect.fn or Effect.fnUntraced, a parameterless Effect.gen bound to a constant, and module-level parameterless functions, which become Effect values instead.
assertion: Use a named Effect.fn("Module.name") with the generator. Pass trailing combinators as extra arguments so they still apply per call.
purpose: Give each call a named trace and stack while preserving resource lifetimes.
---

```diff
-export const make = (id: string) => Effect.gen(function* () { /* … */ }).pipe(Effect.scoped)
+export const make = Effect.fn("Example.make")(function* (id: string) { /* … */ }, Effect.scoped)
```
