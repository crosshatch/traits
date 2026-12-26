---
name: encode-json-through-known-schemas
path: "**/*.{ts,tsx}"
content:
  - stringifyUnknown
  - fromJsonString\((S|Schema)\.Unknown\)
subject: Code that serializes a value to a JSON string through S.Unknown, such as S.fromJsonString(S.Unknown).
assertion: When a schema for the value already exists or can be built from existing schemas, the value is encoded through that schema, for example with JsonString.encode(schema), and not through S.Unknown. Encoding through S.Unknown is acceptable only when no schema describes the value.
purpose: Encoding through the value's schema checks it against the declared shape, rejects excess properties, applies the schema's JSON encoding of transformed fields and sorts keys. S.Unknown passes anything through unchecked, so wrongly shaped values reach prompts, files and output without any error.
---

```diff
-const evidence = yield* S.encodeEffect(S.fromJsonString(S.Unknown))(groups)
+const evidence = yield* JsonString.encode(S.Record(WorkspacePath, Uncertain))(groups)
```
