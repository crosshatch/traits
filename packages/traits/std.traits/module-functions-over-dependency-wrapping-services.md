---
name: module-functions-over-dependency-wrapping-services
path: "**/*.{ts,tsx,mts,cts}"
content: Context\.(Service|Tag)
subject: Effect Context services whose layer only yields other services, such as Database, GitRoot or FileSystem, and values derived from them, then returns methods that close over them.
assertion: "Define the operations as top-level exported functions, effects or streams that yield the services they need in their own bodies, not as a Context service whose layer captures those dependencies. Capturing a context to provide later, deriving a value from another service, or building an effect or stream that starts only when consumed is not state. Keep a service only when its layer holds state or a resource while provided, such as a cache, a running fiber or a scoped connection, or when production programs provide genuinely different implementations. Tests that swap in in-memory versions are no reason to keep one: they can provide in-memory versions of the underlying services."
purpose: A service that only captures other services adds a tag, a layer and an interface that repeats the signatures, and every program must wire it in. It makes nothing swappable that the underlying services don't already make swappable.
---

```diff
-export class AssessmentStore extends Context.Service<AssessmentStore, {
-  readonly record: (target: AssessmentTarget) => Effect.Effect<void, DatabaseError>
-}>()("traits/AssessmentStore") {}
-
-export const layer = Effect.gen(function* () {
-  const db = yield* Database.Database
-  return AssessmentStore.of({ record: (target) => db.insert(/* … */) })
-}).pipe(Layer.effect(AssessmentStore))
+export const record = Effect.fn("AssessmentStore.record")(function* (target: AssessmentTarget) {
+  const db = yield* Database.Database
+  yield* db.insert(/* … */)
+})
```
