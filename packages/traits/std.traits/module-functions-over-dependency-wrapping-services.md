---
name: module-functions-over-dependency-wrapping-services
path: "**/*.{ts,tsx,mts,cts}"
content: Context\.(Service|Tag)
subject: Effect Context services whose layer only yields other services, such as Database, GitRoot or FileSystem, and values derived from them, then returns methods that close over them.
assertion: "Define the operations as top-level exported functions, effects or streams that yield the services they need. Keep a service only when its layer holds state or a resource while provided, such as a cache, a running fiber or a scoped connection, or when production programs provide different implementations. Capturing a context to provide later, deriving a value from another service, and building an effect or stream that starts only when consumed are not state. Tests that swap in in-memory versions are no reason to keep one: they can swap the underlying services."
purpose: Such a service adds a tag, a layer and an interface for every program to wire in, and makes nothing swappable that the underlying services don't.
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
