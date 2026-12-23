---
name: reuse-existing-literal-schemas
path: "**/*.{ts,tsx}"
content: Literals?\(
subject:
  Schema declarations of a literal union or other enumerated set of values.
assertion:
  Reuse or derive from an existing definition of the same values with the same
  meaning, such as another schema or a record whose keys are the values, instead
  of redeclaring the literals. Declare a new set only when no existing
  definition matches in both values and meaning.
purpose:
  One definition keeps modules from drifting apart when a value is added,
  renamed or removed.
---

```diff
 const criteria = { compliant: "...", violation: "...", "not-applicable": "..." }
-export const CaseExpectation = S.Literals(["violation", "compliant", "not-applicable"])
+export const ComplianceLabel = S.Literals(Record.keys(criteria))
```
