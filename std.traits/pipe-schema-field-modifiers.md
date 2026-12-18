---
name: pipe-schema-field-modifiers
path: "**/*.{ts,tsx,mts,cts}"
subject: Optional, nullable, and similar modifiers (S.optionalKey, S.optional, S.NullOr, S.UndefinedOr and the like) applied to fields of Effect Schema structs, classes and other schema field definitions. Combinators from other modules that only share a name, such as effect/cli Flag.optional or Option helpers, are not schema field modifiers.
assertion: "For optional or nullable Effect Schema fields, apply the field modifier using the schema’s own .pipe method, even for a single modifier: location: SourceLocation.pipe(S.optionalKey), not location: S.optionalKey(SourceLocation). Apply the same rule to S.optional, S.NullOr, S.UndefinedOr, and similar field modifiers. This schema-field convention requires .pipe even when there is no chain of successive transformations."
purpose: Keep a field's base schema and its presence or nullability policy readable in a consistent order.
---

```diff
-location: S.optionalKey(SourceLocation)
+location: SourceLocation.pipe(S.optionalKey)
```
