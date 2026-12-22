---
name: lifecycle-shapes-as-variant-schema
path: "**/*.{ts,tsx,mts,cts}"
subject: Groups of schemas or interfaces that describe the same concept at different lifecycle stages, such as applied versus recorded or draft versus saved.
assertion: Declare the shapes once as variants of a single Effect VariantSchema and export each with V.extract. Define shared fields once in the V.Struct, and mark stage-specific fields with V.Field, V.FieldOnly or V.FieldExcept. Do not write the shapes as parallel interfaces or S.Struct definitions that repeat the shared fields.
purpose: Keep a concept's fields in one place, so its lifecycle shapes cannot drift apart and it is clear which fields belong to which stage.
---

```diff
-export interface AppliedEvolution {
-  readonly before: ReadonlyArray<Input>
-  readonly reason: Reason
-}
-export const RecordedEvolution = S.Struct({
-  before: S.Array(FilePin),
-  reason: Reason,
-  timestamp: S.DateTimeUtcFromString
-})
+const V = VariantSchema.make({ variants: ["applied", "recorded"], defaultVariant: "recorded" })
+
+const Definition = V.Struct({
+  before: V.Field({ applied: S.Array(Input), recorded: S.Array(FilePin) }),
+  reason: Reason,
+  timestamp: S.DateTimeUtcFromString.pipe(V.FieldOnly(["recorded"]))
+})
+
+export const AppliedEvolution = V.extract(Definition, "applied")
+export const RecordedEvolution = V.extract(Definition, "recorded")
```
