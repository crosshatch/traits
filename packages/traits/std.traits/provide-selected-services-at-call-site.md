---
name: provide-selected-services-at-call-site
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect helpers that accept a tagged service as an argument solely so the caller can select the instance to use.
assertion: Yield the service tag inside the helper. When the caller selects an instance, supply it with Effect.provideService at the call site so the helper uses that instance even when the ambient service differs.
purpose: Keep helper signatures limited to domain inputs and handle dependencies through Effect's context. Callers can still choose a non-ambient instance without passing services through parameters.
---

```ts
const watchChanges = Effect.fnUntraced(function* (directory: string, status: Effect.Effect<Balance, Database.DatabaseError>, pending: SQL) {
  const db = yield* Database.Database
  // ...
})

const changes = yield* watchChanges(directory, status, pending).pipe(
  Effect.provideService(Database.Database, db)
)
```
