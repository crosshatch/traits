---
name: direct-effect-promise-adapters
path: "**/*.{ts,tsx,mts,cts}"
content: Effect\.(promise|tryPromise)
subject: Adapters from Promise-returning operations to Effect.
assertion: Call Effect.promise or Effect.tryPromise directly at each Promise boundary. Do not introduce a generic helper that only wraps one of them.
purpose: Make asynchronous boundaries explicit without wrappers that add indirection but no behavior.
---

```diff
-const fromPromise = <A>(run: () => Promise<A>) => Effect.promise(run)
-const result = fromPromise(() => client.run())
+const result = Effect.promise(() => client.run())
```
