---
name: schema-decoding-defaults-for-configuration
path: "**/*.{ts,tsx,mts,cts}"
subject: "Optional settings with defaults decoded by Effect Schema from config files, modules, environment variables or caller options. Include configuration schemas, their type aliases and code reading defaulted fields. Exclude settings and checks where absence has distinct meaning (no timeout, agent or gateway), required fields, effect/cli flags, plain parameters, generic schema parsers and domain data such as segments, records, file inputs or parsed documents."
assertion: For schema-decoded configuration, express optional-field defaults with Effect Schema decoding defaults rather than fallback expressions at consumption sites. Decode configuration of unknown type, such as a dynamically imported module, with S.decodeUnknownEffect; when the input is already typed as the schema's Encoded type, such as JSON text decoded through S.fromJsonString, use S.decodeEffect to keep compile-time checking, and expose the schema’s Encoded type for caller-authored configuration so defaulted fields remain optional. For an optional key, use S.withDecodingDefaultKey(Effect.succeed(value)) (key may be omitted but not undefined), not S.withDecodingDefault, which also admits undefined. Required fields need no default, and this rule does not require making them optional.
purpose: Establish configuration defaults once at decoding so consumers can rely on a consistent resolved value.
---

```diff
-const limit = config.limit ?? 10
+// Decode with a default once, then read config.limit directly.
+limit: S.Int.pipe(S.withDecodingDefaultKey(Effect.succeed(10)))
```
