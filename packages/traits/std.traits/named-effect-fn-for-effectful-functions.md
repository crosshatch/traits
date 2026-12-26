---
name: named-effect-fn-for-effectful-functions
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.gen\(
subject: TypeScript functions whose entire body returns Effect.gen, optionally wrapped in combinators, including generic and nested functions. Exclude test bodies given to a test runner such as it.effect, entry points, layer constructors, functions already using Effect.fn or Effect.fnUntraced, a parameterless Effect.gen bound to a constant, and parameterless functions that callers could yield as an Effect value instead.
assertion: Use a named Effect.fn("Module.name") with the generator. Pass trailing combinators as extra arguments so they still apply per call.
purpose: Give each call a named trace and stack while preserving resource lifetimes.
---

```diff
-export const make = (id: string) => Effect.gen(function* () { /* … */ }).pipe(Effect.scoped)
+export const make = Effect.fn("Example.make")(function* (id: string) { /* … */ }, Effect.scoped)
```
