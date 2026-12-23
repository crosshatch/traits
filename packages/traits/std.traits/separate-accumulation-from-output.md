---
name: separate-accumulation-from-output
path: "**/*.{ts,tsx,mts,cts}"
subject: Code that incrementally constructs a readonly result using mutable intermediate state.
assertion: Accumulate only the state needed during construction. Add output-only fields when building the result. Reuse the accumulator directly when it already has the required shape.
purpose: Keep construction concerns independent of the public result type and avoid coupling intermediate state to its serialized representation.
---

```diff
 const group = groups.get(key)
 if (group !== undefined) group.segments.push(segment)
-else groups.set(key, { range, segments: [segment], guidance: guidanceByKey[key] })
+else groups.set(key, { range, segments: [segment] })

-return Record.fromEntries(groups)
+return Record.fromIterableWith(groups, ([key, group]) => [
+  key, { ...group, guidance: guidanceByKey[key] }
+])
```
