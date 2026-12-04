---
name: schema-tagged-union-case-factories
subject: Construction of Effect Schema tagged-union members in TypeScript or TSX.
assertion: 'Construct instances of Effect Schema tagged unions with their
  case-specific factories, not manually tagged object literals:
  Union.cases.Fail.make({ reason }), not { _tag: "Fail", reason }.'
purpose: Keep tagged-union construction aligned with the schema's case
  definitions and validation behavior.
---
```diff
-const outcome = { _tag: "Fail", reason }
+const outcome = Outcome.cases.Fail.make({ reason })
```
