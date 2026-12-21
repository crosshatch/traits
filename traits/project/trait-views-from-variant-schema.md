---
name: trait-views-from-variant-schema
path: packages/traits/**/*.ts
content:
  - \bTrait[A-Z]\w*\b
  - mapFields
  - V\.extract
subject: Schemas that represent Trait itself for a particular lifecycle stage or use, such as a draft, frontmatter, guidance, criteria or revision view. Excludes schema transformations of anything other than Trait.
assertion: Each Trait view is declared as a variant of the VariantSchema in packages/traits/Trait/Trait.ts. Which fields the view includes is set there with V.FieldOnly or V.FieldExcept, and the view's schema comes from V.extract in that file. No Trait view is built as a parallel schema, whether by mapFields, pick/omit, extending another Trait schema, or a separate S.Struct. A field that only one stage uses, such as the draft-only directory, belongs only to that stage's variants.
purpose: Keeping one source of field definitions keeps shared fields, checks and descriptions consistent across Trait views. It also stops a field meant for one stage from leaking into the others, for example a draft placement field reaching saved frontmatter.
---

Add the new view as a variant on `Trait.ts`'s VariantSchema and extract it there.

```diff
-export const TraitDraft = Trait.mapFields((fields) => ({
-  ...fields,
-  directory: WorkspacePath.pipe(S.optionalKey)
-}))
+const V = VariantSchema.make({
+  variants: ["trait", "draft", "frontmatter", "guidance", "criteria", "revision"],
+  defaultVariant: "trait"
+})
+
+const Definition = V.Struct({
+  // ...shared fields with V.FieldOnly / V.FieldExcept membership
+  directory: WorkspacePath.pipe(S.optionalKey, V.FieldOnly(["draft"]))
+})
+
+export const TraitDraft = V.extract(Definition, "draft")
```
