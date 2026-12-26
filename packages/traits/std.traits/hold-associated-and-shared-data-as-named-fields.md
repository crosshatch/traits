---
name: hold-associated-and-shared-data-as-named-fields
path: "**/*.{ts,tsx,mts,cts}"
subject: Types combining an existing domain value with extra data, excluding generic constraints, framework-required inheritance and externally prescribed shapes. In .ts and .tsx files, also types that share some fields while each has fields the others lack. Exclude variants of one VariantSchema definition and fields that every case of one tagged union declares with the same schema, which are hoisted instead.
assertion: A type that combines an existing domain value with additional data represents that value as a named field. It uses inheritance or an intersection only when the resulting type is a genuine specialization that can substitute for the original. A struct schema that combines an existing named schema with extra fields nests that schema under a field of its own instead of spreading it with ...Schema.fields. In .ts and .tsx files, fields shared by types that only partly overlap are declared once in a separate definition, and each type holds that definition as one named field. No such type spreads its fields, extends it or intersects with it. Neither type picks the shared fields out of the other, and neither repeats them. When the shared subset is a single field, the shared definition is that field's schema, held under the field's key; types that each declare that key with the same named schema conform. Where a shared definition lives and how it is named follow the project's conventions for shared fields.
purpose: "Preserve domain boundaries and avoid coupling types merely to reuse fields. A separate definition keeps the common shape in one neutral place, so the copies can't drift apart. Holding it as a named field keeps it a distinct value: it can be passed around whole, and the types aren't coupled just to reuse fields."
---

A review proposal contains a pinned dismissal alongside review metadata.

```diff
-interface Proposal extends PinnedAssessment<Dismissal> {
+interface Proposal {
+  readonly dismissal: PinnedAssessment<Dismissal>
   readonly findingId: FindingId
 }
```

A success struct reuses an existing outcome schema.

```diff
 export const Success = S.Struct({
-  ...TraitAdoption.TraitAdoptionOutcome.fields,
+  outcome: TraitAdoption.TraitAdoptionOutcome,
   remaining: S.Int
 })
```

A process error and a process result share the exit details while each has fields the other lacks.

```diff
+const ProcessExit = S.Struct({ executable: S.String, args: S.Array(S.String), exitCode: S.Int, stderr: S.String })
+
-class ProcessError extends S.TaggedError<ProcessError>()("ProcessError", {
-  executable: S.String,
-  args: S.Array(S.String),
-  exitCode: S.Int,
-  stderr: S.String
-}) {}
+class ProcessError extends S.TaggedError<ProcessError>()("ProcessError", { exit: ProcessExit }) {}

-interface ProcessResult {
-  readonly executable: string
-  readonly args: ReadonlyArray<string>
-  readonly exitCode: number
-  readonly stderr: string
+interface ProcessResult {
+  readonly exit: ProcessExit
   readonly stdout: string
 }
```
