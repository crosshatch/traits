---
name: named-types-over-return-type-extraction
path: "**/*.{ts,tsx}"
content: ReturnType<
subject:
  TypeScript types derived from a function's return type with ReturnType<typeof
  ...>.
assertion:
  Model the value as a named type or schema first, have the function return it,
  and reference that name instead of ReturnType<typeof fn>.
purpose:
  Pulling a type out of a function usually means it was never modeled upfront,
  which leaves a gap in the project's schemas.
---

```diff
-  readonly split: ReturnType<typeof Splitter.make>
+  readonly split: Splitter
```
