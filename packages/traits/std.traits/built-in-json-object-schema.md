---
name: built-in-json-object-schema
path: "**/*.{ts,tsx,mts,cts}"
content: Record\(
subject: Effect Schema definitions for arbitrary JSON objects.
assertion: Use Schema.JsonObject for arbitrary JSON objects instead of defining an equivalent ad hoc record schema such as Schema.Record(Schema.String, Schema.Unknown). Keep explicit schemas when validating a specific object structure.
purpose: Reuse the built-in schema and restrict arbitrary object values to JSON-compatible data.
---

```diff
-const Settings = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
+const Settings = Schema.fromJsonString(Schema.JsonObject)
```
