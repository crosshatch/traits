---
name: pipe-schema-field-modifiers
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Effect Schema field modifiers such as S.optionalKey, S.optional, S.NullOr and
  S.UndefinedOr. Exclude unrelated CLI and Option helpers.
assertion: Apply even a single modifier through the field schema’s .pipe method.
purpose: Show the base schema before its presence or nullability policy.
---

```diff
-location: S.optionalKey(SourceLocation)
+location: SourceLocation.pipe(S.optionalKey)
```
