---
name: named-effect-fn-for-effectful-functions
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.gen\(
subject:
  Exported or module-level TypeScript functions, including generic ones, whose
  entire body returns Effect.gen, optionally wrapped in combinators. Exclude
  inline effects in test bodies, entry points and layer constructors.
assertion:
  Use a named Effect.fn("Module.name") with the generator. Pass trailing
  combinators as extra arguments so they still apply per call.
purpose:
  Give each call a named trace and stack while preserving resource lifetimes.
---

```diff
-export const make = (id: string) => Effect.gen(function* () { /* … */ }).pipe(Effect.scoped)
+export const make = Effect.fn("Example.make")(function* (id: string) { /* … */ }, Effect.scoped)
```
