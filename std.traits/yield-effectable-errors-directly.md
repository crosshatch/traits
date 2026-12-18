---
name: yield-effectable-errors-directly
path: "**/*.{ts,tsx,mts,cts}"
subject: "Returning or yielding an effectable error as a failing Effect, directly or wrapped in Effect.fail. Include inline errors, variables and parameters, including stubs such as `decide: () => answer`. Exclude callbacks expected to produce plain error values, such as the error callbacks of Effect.filterOrFail and Effect.fromOption, the catch handlers of Effect.try and Effect.tryPromise, and Effect.mapError callbacks."
assertion: "When an Effect error value is itself effectable, return or yield it directly instead of wrapping it with Effect.fail: return error, not return Effect.fail(error). This includes concise arrow bodies and stubbed service methods, such as () => error rather than () => Effect.fail(error). An error is effectable when its class is, such as Data.TaggedError, S.TaggedError and PlatformError instances, regardless of whether it was built with new, .make or a helper such as PlatformError.systemError. Keep Effect.fail for error values that are not effectable."
purpose: Express effectable failures directly without redundant failure wrappers.
---

```diff
-return yield* Effect.fail(MissingDocument.make({ path }))
+return yield* MissingDocument.make({ path })
```
