---
name: stream-incremental-results-instead-of-effect-callbacks
path: "**/*.{ts,tsx}"
content: \bon[A-Z]\w*\??\s*:\s*\([^)]*\)\s*=>\s*Effect\.Effect<
subject: An effectful function that produces results incrementally, such as one batch of results per request, and takes a caller-supplied effect callback that it calls with each batch.
assertion: Return a Stream of the incremental results and let the caller map or tap over it, for example to save each item. Do not also return the combined result. Callbacks that do not hand results back to the caller, such as a strategy the function needs to compute its own output, are fine.
purpose: Let the caller decide what happens to each result, and keep the caller's errors and requirements out of the function's signature.
---

```diff
-export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* ({ pack, onAssessed }: {
-  readonly pack: Conformance.Question
-  readonly onAssessed: (assessed: ReadonlyArray<Assessed>) => Effect.Effect<void, DatabaseError>
-}) { /* … calls onAssessed per request, then returns every result again */ })
+export const evaluatePack = Effect.fn("Evaluation.evaluatePack")(function* ({ pack }: {
+  readonly pack: Conformance.Question
+}) { /* … returns a Stream<ReadonlyArray<Assessed>> */ }, Stream.unwrap)

-yield* evaluatePack({ pack, onAssessed: save })
+yield* evaluatePack({ pack }).pipe(Stream.runForEach(save))
```
