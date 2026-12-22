---
name: hoist-shared-prefix-from-conditional-strings
path: "**/*.{ts,tsx}"
subject: Conditional expressions whose branches produce strings or template literals that begin with the same literal text.
assertion: Write the shared leading text once, outside the conditional, and branch only on the part that differs.
purpose: Show what actually varies and keep the shared text in one place.
---

```diff
-root ? "Save in: repository root" : `Save in: ${directory}/`
+`Save in: ${root ? "repository root" : `${directory}/`}`
```
