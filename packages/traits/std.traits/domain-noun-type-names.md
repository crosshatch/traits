---
name: domain-noun-type-names
path: "**/*.{ts,tsx}"
content: export (?:type|interface) [A-Z][a-z]{2,}(?:ed|able|ible)\b
subject: Exported type aliases, interfaces or schemas whose whole name is one adjective or participle. Names that pair it with a noun, such as IncompleteCheck, are out of scope.
assertion: Name the thing the type describes, even when consumers reach it through a namespace import.
purpose: A quality alone does not say whether the type is a reason, a record, a count or a state.
---

```diff
-export type Pruned = Record<Unreachable | "kept", number>
+export type PrunedAssessmentCounts = Record<UnreachableAssessmentReason | "kept", number>
```
