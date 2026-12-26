---
name: inline-json-string-transcoders-of-named-schemas
path: "**/*.{ts,tsx}"
content: (const|let) \w+ = JsonString\.(encode|decode)\(
subject: Constants bound to the result of JsonString.encode or JsonString.decode, such as const encodeInsight = JsonString.encode(S.String).
assertion: When the argument to JsonString.encode or JsonString.decode is a named schema passed directly, such as S.String, S.JsonObject or JournalEntry, the transcoder is not bound to a constant. Instead, JsonString.encode(schema) or JsonString.decode(schema) is written inline at each use. This does not apply when the schema is built at the call, such as S.Array(X), because each construction creates a new WeakMap key.
purpose: JsonString caches transcoders in a WeakMap keyed by schema, so repeated calls with the same named schema already return the same transcoder. A named constant only adds an indirection and gives readers another name to resolve.
---

```diff
-const encodeInsight = JsonString.encode(S.String)
-const feedback = yield* pipe(insight, encodeInsight)
+const feedback = yield* pipe(insight, JsonString.encode(S.String))
```
