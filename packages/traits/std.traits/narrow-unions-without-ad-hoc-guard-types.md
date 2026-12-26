---
name: narrow-unions-without-ad-hoc-guard-types
path: "**/*.{ts,tsx}"
subject: 'Hand-written TypeScript types that narrow a type to one member of a discriminated union, such as `Finding & { readonly verdict: Extract<Verdict, { _tag: "Suspicion" }> }`, together with custom type-guard functions that return them.'
assertion: Before declaring such a narrowed type and guard, reuse an existing function or projection that already yields the narrowed data, or narrow with control flow on the discriminant where the value is used. Declare a narrowed type and guard only when neither exists and several call sites need the same narrowing.
purpose: Ad-hoc narrowed types and guards duplicate what the union and its existing projections already express. They add names readers must trace and suggest the types were not modeled well.
---

```diff
-export type SuspicionFinding = Finding & { readonly verdict: Extract<FindingVerdict, { readonly _tag: "Suspicion" }> }
-export const isSuspicion = (finding: Finding): finding is SuspicionFinding => finding.verdict._tag === "Suspicion"
-const previous = Array.filter(before.findings, isSuspicion)
-for (const finding of previous) acceptedIds.has(finding.verdict.metadata.id)
+const previous = suspicions(before)
+for (const { suspicion } of previous) acceptedIds.has(suspicion.metadata.id)
```
