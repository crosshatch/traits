---
name: narrow-unions-without-ad-hoc-guard-types
path: "**/*.{ts,tsx}"
subject: 'Hand-written TypeScript types that narrow a type to one member of a discriminated union, such as `Finding & { readonly verdict: Extract<Verdict, { _tag: "Deviation" }> }`, together with custom type-guard functions that return them.'
assertion: Before declaring such a narrowed type and guard, reuse an existing function or projection that already yields the narrowed data, or narrow with control flow on the discriminant where the value is used. Declare a narrowed type and guard only when neither exists and several call sites need the same narrowing.
purpose: Ad-hoc narrowed types and guards duplicate what the union and its existing projections already express. They add names readers must trace and suggest the types were not modeled well.
---

```diff
-export type DeviationFinding = Finding & { readonly verdict: Extract<FindingVerdict, { readonly _tag: "Deviation" }> }
-export const isDeviation = (finding: Finding): finding is DeviationFinding => finding.verdict._tag === "Deviation"
-const previous = Array.filter(before.findings, isDeviation)
-for (const finding of previous) acceptedIds.has(finding.verdict.metadata.id)
+const previous = deviations(before)
+for (const { deviation } of previous) acceptedIds.has(deviation.metadata.id)
```
