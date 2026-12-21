---
name: prefer-composition-for-associated-data
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Types that combine an existing domain value with additional data. Exclude
  generic constraints, framework-required inheritance and externally prescribed
  shapes.
assertion:
  Represent the existing value as a named field. Use inheritance or an
  intersection only when the resulting type is a genuine specialization that can
  substitute for the original.
purpose:
  Preserve domain boundaries and avoid coupling types merely to reuse fields.
---

A review proposal contains a pinned dismissal alongside review metadata.

```diff
-interface Proposal extends PinnedAssessment<Dismissal> {
+interface Proposal {
+  readonly dismissal: PinnedAssessment<Dismissal>
   readonly findingId: FindingId
 }
```
