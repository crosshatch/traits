---
name: trait-views-from-variant-schema
path: packages/traits/**/*.ts
content:
  - \bTrait[A-Z]\w*\b
  - mapFields
  - V\.extract
subject: Schemas that represent Trait itself for a particular lifecycle stage or use, such as a draft, frontmatter, guidance, criteria or revision view. Excludes schema transformations of anything other than Trait.
assertion: "Declare each Trait view as a variant of the VariantSchema in packages/traits/Trait/Trait.ts: set its fields there with V.FieldOnly or V.FieldExcept and take its schema from V.extract in that file. Do not build a view as a parallel schema through mapFields, pick/omit, extension of another Trait schema or a separate S.Struct. A field that only one stage uses, such as the draft-only directory, belongs only to that stage's variants."
purpose: One source of field definitions keeps shared fields, checks and descriptions consistent across Trait views and keeps a stage-only field, such as draft placement, out of saved frontmatter.
---

```diff
-export const TraitDraft = Trait.mapFields((fields) => ({
-  ...fields,
-  directory: WorkspacePath.pipe(S.optionalKey)
-}))
+const Definition = V.Struct({
+  // ...
+  directory: WorkspacePath.pipe(S.optionalKey, V.FieldOnly(["draft"]))
+})
+
+export const TraitDraft = V.extract(Definition, "draft")
```
