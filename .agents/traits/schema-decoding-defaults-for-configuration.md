---
name: schema-decoding-defaults-for-configuration
subject: Schema-backed configuration with optional defaults in TypeScript or TSX.
assertion: For schema-decoded configuration, express optional-field defaults
  with Effect Schema decoding defaults rather than fallback expressions at
  consumption sites. Decode imported configuration with S.decodeUnknownEffect,
  and expose the schema’s Encoded type for caller-authored configuration so
  defaulted fields remain optional.
purpose: Establish configuration defaults once at decoding so consumers can rely
  on a consistent resolved value.
---
```diff
-const limit = config.limit ?? 10
+// Decode with a default once, then read config.limit directly.
+limit: S.Int.pipe(S.withDecodingDefault(() => 10))
```
