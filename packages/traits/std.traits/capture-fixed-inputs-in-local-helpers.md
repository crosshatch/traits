---
name: capture-fixed-inputs-in-local-helpers
path: "**/*.{ts,tsx,mts,cts}"
subject: Helpers used only within one enclosing operation. Applies to ordinary inputs, not Effect context services. Excludes helpers that only forward arguments into an error constructor.
assertion: Prefer defining the helper locally and capturing fixed ordinary inputs rather than hoisting it and passing the same unchanged inputs at every call. Retain broader scope when reuse, a meaningful API boundary, or construction costs justify it.
purpose: Keep helper ownership clear and avoid redundant argument plumbing.
---

```diff
-const label = (prefix: string, id: string) => `${prefix}:${id}`
-
 const render = (prefix: string, ids: ReadonlyArray<string>) => {
+  const label = (id: string) => `${prefix}:${id}`
-  const first = label(prefix, ids[0])
-  const rest = ids.slice(1).map((id) => label(prefix, id))
+  const first = label(ids[0])
+  const rest = ids.slice(1).map(label)
```
