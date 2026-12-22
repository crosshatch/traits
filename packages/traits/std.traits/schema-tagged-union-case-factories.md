---
name: schema-tagged-union-case-factories
path: "**/*.{ts,tsx,mts,cts}"
subject: Decoded members of Effect Schema tagged unions with `.cases`, including expected test values. Exclude tag reads and matches, Option/Result/Exit/Cause, standalone classes or errors, type-only unions (including Data.TaggedEnum), encoded values and transformation decode outputs. Inputs to S.decode*, S.is and S.validate* are exempt, including nested objects, invalid fixtures and runtime-selected tags.
assertion: Construct each decoded member directly through `Union.cases.Member.make(...)`. Do not destructure or alias `.cases` or individual case factories.
purpose: Keep construction and validation aligned with the schema and make the owning union visible at each construction site.
---

```diff
-const outcome = { _tag: "Fail", reason }
+const outcome = Outcome.cases.Fail.make({ reason })
```

```diff
-const { Timeout } = PreludeFailureReason.cases
-return Timeout.make({})
+return PreludeFailureReason.cases.Timeout.make({})
```
