---
name: extract-tag-for-union-members
path: "**/*.{ts,tsx}"
content: Extract<[^>]*_tag
subject: 'TypeScript type expressions that select one member of a `_tag`-discriminated union, such as `Extract<Union, { readonly _tag: "Tag" }>`.'
assertion: Select the member with effect's `Types.ExtractTag<Union, "Tag">`. Do not use `Extract` with a `{ _tag }` object type.
purpose: Types.ExtractTag states the intent directly and needs no hand-written object type.
---

```diff
-  readonly request: Extract<AllowanceOutcome, { readonly _tag: "InputRequired" }>
+  readonly request: Types.ExtractTag<AllowanceOutcome, "InputRequired">
```
