---
name: combined-between-checks-for-paired-bounds
path: "**/*.{ts,tsx}"
content: isMinLength\(|isMaxLength\(
subject: Effect Schema checks that apply both a minimum-length and a maximum-length check to the same schema.
assertion: Use the single combined check, `S.isBetweenLength(minimum, maximum)`, instead of pairing `S.isMinLength` with `S.isMaxLength`. A schema with only one bound keeps its single check.
purpose: State a range once with the built-in shorthand so both bounds read as one constraint.
---

```diff
-S.Array(Item).check(S.isMinLength(1), S.isMaxLength(4))
+S.Array(Item).check(S.isBetweenLength(1, 4))
```
