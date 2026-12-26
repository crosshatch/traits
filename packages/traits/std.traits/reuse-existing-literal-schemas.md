---
name: reuse-existing-literal-schemas
path: "**/*.{ts,tsx}"
content: Literals?\(
subject: Schema declarations of a literal union or other enumerated set of values, and records keyed by those values.
assertion: The set is declared once as an S.Literals schema that lists its values, and its static type is taken from that schema. A record keyed by the values, such as a table of criteria, is constrained with `satisfies Record<Type, …>`, widening the key type for any extra keys it has, such as `Record<Type | "unrelated", string>`, instead of being the source the schema derives its values from with Record.keys. Another schema of the same values with the same meaning reuses or derives from that schema instead of redeclaring the literals. A new set is declared only when no existing definition matches in both values and meaning.
purpose: One definition keeps modules from drifting apart when a value is added, renamed or removed, and listing the values in the schema makes the set readable where it is declared while the compiler still checks that every record covers it.
---

```diff
-export const insightRelationCriteria = {
-  covered: "…",
-  contradicts: "…",
-  refines: "…",
-  unrelated: "…"
-}
-export const InsightRelation = S.Literals(Record.keys(insightRelationCriteria)).pick(["covered", "contradicts", "refines"])
+export type InsightRelation = typeof InsightRelation.Type
+export const InsightRelation = S.Literals(["covered", "contradicts", "refines"])
+
+export const insightRelationCriteria = {
+  covered: "…",
+  contradicts: "…",
+  refines: "…",
+  unrelated: "…"
+} satisfies Record<InsightRelation | "unrelated", string>
```

```diff
-export const CaseExpectation = S.Literals(["deviation", "conforming", "not-applicable"])
+export const CaseExpectation = ConformanceLabel
```
