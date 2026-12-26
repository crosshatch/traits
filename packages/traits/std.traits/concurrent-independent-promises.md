---
name: concurrent-independent-promises
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.(?:promise|tryPromise)\(
subject: Async callbacks passed to Effect.promise or Effect.tryPromise that await several promise-returning calls.
assertion: "Run independent promise-returning calls as separate Effect.promise or Effect.tryPromise effects, combined with Effect.all and { concurrency: \"unbounded\" }. Do not await them one after another inside a single async callback. Sequential awaits are fine when a call needs an earlier call's result or when the calls must run in order."
purpose: Independent async work should run concurrently instead of waiting on each other.
---

```diff
-const expectedSchema = Effect.promise(async () =>
-  generateMigration(await generateDrizzleJson({}), await generateDrizzleJson(T))
-)
+const expectedSchema = Effect.all(
+  [Effect.promise(() => generateDrizzleJson({})), Effect.promise(() => generateDrizzleJson(T))],
+  { concurrency: "unbounded" }
+).pipe(Effect.flatMap(([empty, current]) => Effect.promise(() => generateMigration(empty, current))))
```
