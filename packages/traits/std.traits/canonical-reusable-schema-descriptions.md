---
name: canonical-reusable-schema-descriptions
path: "**/*.{ts,tsx,mts,cts}"
content: "description\\s*:"
subject: Description annotations on reusable project-defined Effect schemas that carry their own description, and their use as object fields. Exclude built-in primitives and checks without a domain description, such as S.String, S.NonEmptyString, S.Natural and S.Finite.
assertion: Describe a reusable schema's intrinsic meaning once, with .annotate({ description }) on the schema. A field whose semantics are unchanged uses that schema directly, without repeating or replacing its description. Field-specific context goes in .annotateKey({ description }), which never replaces the schema's description and violates this only when it merely repeats it. Replace the description at a use site only when that use intentionally means something different, preserving relevant constraints. Keep field TSDoc aligned with the inherited or contextual description. An inline composite created at the field, such as S.Array(X) or S.NonEmptyArray(X), may be described with .annotate when X keeps its own description.
purpose: Preserve canonical domain documentation and prevent redundant or less informative field annotations from obscuring it.
---

```diff
-reason: ExecutionScope.annotate({ description: "The scope." })
+reason: ExecutionScope
-pass: Probability.annotateKey({ description: "A probability between zero and one." })
+pass: Probability.annotateKey({ description: "Probability that the input satisfies the assertion." })
```
