---
name: trait-views-from-variant-schema
path: packages/traits/**/*.ts
content:
  - \bTrait[A-Z]\w*\b
  - mapFields
  - V\.extract
  - \b(?:pick|omit)\b
  - \bTrait\.(?:Trait\.)?(?:fields|extend)\b
subject: Schemas that represent Trait itself for a particular lifecycle stage or use, such as a frontmatter, guidance, criteria, claim or revision view. Excludes schema transformations of anything other than Trait, and schemas that pair a Trait with data outside the trait definition, such as an evolution draft's placement directory, which hold the Trait as a named field.
assertion: "Each Trait view is one of the related shapes that centralized-domain-schema-variants covers, and its variant is declared in the VariantSchema in packages/traits/Trait/Trait.ts: its fields are set there with V.FieldOnly or V.FieldExcept and its schema is taken from V.extract in that file, not in the module that uses the view. A field that only one stage uses, such as the revision-only reason, belongs only to that stage's variants."
purpose: One source of field definitions keeps shared fields, checks and descriptions consistent across Trait views and keeps a stage-only field, such as a revision's reason, out of saved frontmatter.
---

```diff
-export const TraitRevision = TraitFrontmatter.mapFields((fields) => ({
-  ...Struct.pick(fields, ["subject", "assertion"]),
-  trait: WorkspacePath,
-  reason: Reason
-}))
+const Definition = V.Struct({
+  // ...
+  trait: V.Field({ revision: WorkspacePath }),
+  reason: Reason.pipe(V.FieldOnly(["revision"]))
+})
+
+export const TraitRevision = V.extract(Definition, "revision")
```

Placement is not a Trait view. A draft holds the Trait as a named field beside its directory:

```ts
// Evolution/Evolution.ts
export const TraitDraft = S.Struct({ directory, trait: Trait })
```
