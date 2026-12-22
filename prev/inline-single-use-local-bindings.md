---
name: inline-single-use-local-bindings
path: "**/*.{ts,tsx,mts,cts}"
subject: Local const bindings inside functions or generator bodies that name a plain expression and are referenced exactly once. Exclude bindings of a yielded or awaited value (`const x = yield* …`, `const x = await …`), destructuring bindings, and bindings of functions or callbacks.
assertion: Inline a local binding that is referenced exactly once, and write its value directly at the use site. Keep the binding when it is referenced more than once, as with a `batch` object passed to both `Batches.assertFits(batch)` and `Batches.stream(batch)`. Also keep it when inlining would change evaluation order or side effects.
purpose: Readers see each value where it is used and don't have to trace a name that only adds indirection.
---

```diff
-    const decisions = Record.fromIterableWith(findings, toDecision)
-    return yield* decide({ input, decisions })
+    return yield* decide({ input, decisions: Record.fromIterableWith(findings, toDecision) })
```

A yielded value stays bound, as `yield-before-call-arguments` requires:

```ts
const spend = yield* DecisionSpend.fromResponse(response)
yield* allowance.record(spend)
```
