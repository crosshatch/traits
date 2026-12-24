---
name: nest-existing-schemas-instead-of-spreading-fields
path: packages/traits/**/*.ts
content: \.\.\.[\w.]+\.fields\b
subject: A struct schema that combines an existing named schema with extra fields.
assertion: The existing schema is nested under a field of its own in the new struct. Its fields are not spread into the new struct with ...Schema.fields.
purpose: Keep the reused schema as one identifiable value in the new shape, separate from the fields added alongside it.
---

```diff
 export const Success = S.Struct({
-  ...TraitAdoption.TraitAdoptionOutcome.fields,
+  outcome: TraitAdoption.TraitAdoptionOutcome,
   remaining: S.Int
 })
```
