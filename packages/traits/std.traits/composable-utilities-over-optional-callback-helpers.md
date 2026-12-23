---
name: composable-utilities-over-optional-callback-helpers
path: "**/*.{ts,tsx}"
content: \b\w+\?\s*:\s*\([^)]*\)\s*=>
subject:
  A helper or higher-order function that takes an optional callback parameter
  and switches its behavior on whether the callback was given.
assertion:
  Write the steps where they are needed, or compose small functions that each do
  one thing, instead of routing them through the helper. Optional callbacks that
  only customize one step and never change which work the function does are
  fine.
purpose:
  With an optional callback, one function holds two behaviors. Callers have to
  know which one they get, and the generic parameters pile up. Plain steps and
  small functions are easier to read, test and reuse.
---

```diff
-const resolve = (parse, digest?: (content) => Digest) => (input) => {
-  const content = parse(input)
-  return { pin: digest === undefined ? pinSource(input) : pinBy(input.path, digest(content)), content }
-}
-const resolveTrait = resolve(parseTrait, digestCriteria)
+const resolveTrait = (input) => {
+  const content = parseTrait(input)
+  return { pin: pinBy(input.path, digestCriteria(content)), content }
+}
```
