---
name: extend-generic-utilities-instead-of-parallel-domain-types
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Domain-specific types and helper functions whose shape or role duplicates an
  existing domain-neutral generic utility, apart from extra domain data.
assertion:
  Do not declare a parallel domain-specific type or helper that copies the shape
  of an existing generic utility. Reuse the generic utility, or make it abstract
  enough to carry the extra data.
purpose:
  Keep one abstraction for each concept, so that domains share the same
  construction and handling code.
---

```diff
-const ResolvedTrait = S.Struct({ ...ResolvedFile(Trait).fields, criteria: Digest })
+const ResolvedTrait = ResolvedFile(Trait)
```
