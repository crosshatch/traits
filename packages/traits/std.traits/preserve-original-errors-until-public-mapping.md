---
name: preserve-original-errors-until-public-mapping
path: "**/*.{ts,tsx,mts,cts}"
subject: Intermediate Results where the consumer only distinguishes success from failure and assigns a single public reason for failure. Exclude a function that wraps its own failures in its domain error while keeping the original as the cause, and a boundary that must not fail its host, such as a plugin hook, which logs the cause and reports a fixed message.
assertion: Keep the original error in the Result and assign the public reason when consuming the failure. Preserve the boundary between recoverable and fatal errors.
purpose: Avoid redundant conversions and retain the original cause until the caller needs a public reason.
---

```diff
-const read = yield* inputs.read(path).pipe(Effect.mapError(() => "Unreadable" as const), Effect.result)
+const read = yield* Effect.result(inputs.read(path))
 // ...
-if (Result.isFailure(read)) return reject(id, read.failure)
+if (Result.isFailure(read)) return reject(id, "Unreadable")
```
