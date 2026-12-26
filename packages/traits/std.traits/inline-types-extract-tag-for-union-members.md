---
name: inline-types-extract-tag-for-union-members
path: "**/*.{ts,tsx}"
content: Extract<[^>]*_tag
subject: 'TypeScript type expressions that select one member of a `_tag`-discriminated union, such as `Extract<Union, { readonly _tag: "Tag" }>`, including local aliases declared only to hold such a selection.'
assertion: Select the member with effect's `Types.ExtractTag<Union, "Tag">` and write it inline where the type is used. Do not use `Extract` with a `{ _tag }` object type, and do not declare an alias just to name the selection.
purpose: Types.ExtractTag states the intent directly and needs no hand-written object type. Inlining it shows which union and member are meant at the point of use, without an extra name to trace.
---

```diff
-type InputRequired = Extract<AllowanceOutcome, { readonly _tag: "InputRequired" }>
-
 export interface OpenPrompt {
   readonly context: PromptContext
-  readonly request: InputRequired
+  readonly request: Types.ExtractTag<AllowanceOutcome, "InputRequired">
 }
```
