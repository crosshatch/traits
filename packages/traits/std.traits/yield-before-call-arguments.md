---
name: yield-before-call-arguments
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect generator expressions using yield*.
assertion:
  Bind the yielded value first or use Effect.map when yield* occurs inside a
  call argument (including nested literals and assertions) or as a .pipe
  receiver. Stop at function boundaries, including generator callbacks. Allow
  yielding an entire call or pipeline and ordinary assignments, returns and
  conditions.
purpose: Keep effect sequencing and argument evaluation order clear.
---

```diff
-expect(yield* load).toEqual(expected)
+const value = yield* load
+expect(value).toEqual(expected)
```
