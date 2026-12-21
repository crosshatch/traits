---
name: schema-tagged-union-case-factories
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Decoded members of Effect Schema tagged unions with `.cases`, including
  expected test values. Exclude tag reads and matches, Option/Result/Exit/Cause,
  standalone classes or errors, type-only unions (including Data.TaggedEnum),
  encoded values and transformation decode outputs. Inputs to S.decode*, S.is
  and S.validate* are exempt, including nested objects, invalid fixtures and
  runtime-selected tags.
assertion:
  Construct each decoded member with its case factory or an alias of that
  factory.
purpose: Keep construction and validation aligned with the schema.
---

```diff
-const outcome = { _tag: "Fail", reason }
+const outcome = Outcome.cases.Fail.make({ reason })
```
