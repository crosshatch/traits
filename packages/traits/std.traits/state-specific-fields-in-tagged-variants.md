---
name: state-specific-fields-in-tagged-variants
path: "**/*.{ts,tsx,mts,cts}"
subject: Types, schemas, classes and state objects with fields that are only set and read during one operation or in one state, and are undefined or meaningless otherwise. Exclude fields whose value is genuinely optional in the domain, lazily initialized caches with a clear owner, and fields set before the object is first used.
assertion: Split the type into tagged variants, with Schema.TaggedUnion or Data.TaggedEnum, so each state carries only the fields that are valid in it, or extract the fields and the code that uses them into their own type.
purpose: Make the valid fields visible from the type, so readers and the compiler know which fields exist in each state instead of guessing from other fields.
---

```diff
-interface Prompt {
-  readonly status: "open" | "answered"
-  readonly requestId?: string
-  readonly answer?: Money.UsdLimit
-}
+type Prompt = Data.TaggedEnum<{
+  readonly Open: { readonly requestId: string }
+  readonly Answered: { readonly answer: Money.UsdLimit }
+}>
```
