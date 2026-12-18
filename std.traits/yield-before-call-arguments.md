---
name: yield-before-call-arguments
path: "**/*.{ts,tsx,mts,cts}"
subject: "Uses of yield* in Effect generators."
assertion: "Report a violation only when a yield* expression occurs in a call argument, such as transform(yield* load) or expect(yield* load), or when the yielded value is the receiver of .pipe, as in (yield* load).pipe(f). Any call counts, including assertion helpers such as assert.deepEqual(yield* available(x), expected). Do not count calls inside the effect being yielded: in assert.deepEqual(yield* available(x), expected), available(x) is not a violation, but passing its yielded value to assert.deepEqual is. Assignments, returns and conditions such as while (!(yield* check().pipe(f))) are allowed. A yield* inside an object or array literal is a violation only when that literal is itself a call argument: transform({ value: yield* load }) violates, but const headers = { key: yield* value } and return [{ url: yield* url }] are allowed. A generator function passed to Effect.gen, Effect.fn, Effect.fnUntraced or any other call, and an Effect.gen that is itself a call argument, does not make the yields in its body call arguments. To fix a violation, use yield* load.pipe(Effect.map(transform)) or yield into a local variable before the call."
purpose: Keep effect sequencing separate from call arguments so evaluation order remains easy to follow.
---

```diff
-const result = transform(yield* load)
+const result = yield* load.pipe(Effect.map(transform))
```

Test assertions:

```diff
-expect(yield* TraitsConfig.load).toEqual(expected)
+const config = yield* TraitsConfig.load
+expect(config).toEqual(expected)
```

Yielded value as a `.pipe` receiver:

```diff
-const names = (yield* listTraits).pipe(Array.map((trait) => trait.name))
+const names = yield* listTraits.pipe(Effect.map(Array.map((trait) => trait.name)))
```
