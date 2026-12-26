---
name: keep-schema-failures-typed
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.orDie
subject: Effect.orDie applied to an effect whose failures include schema decoding or validation errors, such as S.decodeEffect, makeEffect or Digest.fromJson.
assertion: The schema failure stays in the typed error channel, so the effect does not pass through Effect.orDie, even when the value is believed to be valid already.
purpose: A typed SchemaError can be reported, caught or mapped by callers, while a defect hides a malformed value behind a crash and makes the error channel lie about what can fail.
---

```diff
-  const decoded = yield* pipe(related, S.decodeEffect(S.Array(RelatedTrait)), Effect.orDie)
+  const decoded = yield* pipe(related, S.decodeEffect(S.Array(RelatedTrait)))
```
