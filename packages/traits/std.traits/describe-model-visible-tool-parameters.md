---
name: describe-model-visible-tool-parameters
path: "**/*.{ts,tsx,mts,cts}"
content: Tool\.make
subject: Model-visible parameter schemas of tools defined with effect/ai.
assertion: Every model-visible parameter field has a concise schema description of its purpose and any non-obvious constraints or interactions. A field whose schema is imported from another module may carry its description there.
purpose: Help models supply valid tool arguments and understand constraints that field names alone cannot convey.
---

```diff
-approved: S.Boolean.pipe(S.optionalKey)
+approved: S.Boolean.annotateKey({ description: "Set true only after approval of the exact replacement." }).pipe(S.optionalKey)
```
