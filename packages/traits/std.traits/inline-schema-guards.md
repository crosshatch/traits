---
name: inline-schema-guards
path: "**/*.{ts,tsx,mts,cts}"
content: ^(?:export\s+)?const\s+\w+\s*=\s*S(?:chema)?\.is\(
subject: Module-level constants whose value is only a schema type guard, such as `const isSegment = S.is(SegmentAssessment)`.
assertion: The guard is written as `S.is(Schema)(value)` where it is used instead of being bound to its own module-level constant.
purpose: A schema guard is cheap to build, so a named constant adds an indirection and a name to keep in sync with the schema without saving meaningful work. Writing it inline shows which schema is checked at the point of the check.
---

```diff
-const isSegment = S.is(SegmentAssessment)
-
 export const toAssessment = (row: T.segments["$inferSelect"]) => {
   const segment = { /* … */ }
-  return isSegment(segment) ? segment : undefined
+  return S.is(SegmentAssessment)(segment) ? segment : undefined
 }
```
