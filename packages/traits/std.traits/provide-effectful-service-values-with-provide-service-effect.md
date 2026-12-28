---
name: provide-effectful-service-values-with-provide-service-effect
path: "**/*.{ts,tsx,mts,cts}"
content: provideService\b
subject: Service values that are computed by running effects only so they can be passed to Effect.provideService.
assertion: Pass the effect that builds the value to Effect.provideServiceEffect at the provide site, combining several effectful fields with Effect.all. Do not yield the value into a local variable first. A value that is also used elsewhere in the function may stay in a variable.
purpose: Keep the construction of a service next to where it is provided, without an intermediate variable that exists only to carry it there.
---

```diff
-const selection = {
-  files: yield* fromCurrentDirectory(args.paths),
-  traits: yield* fromCurrentDirectory(args.trait)
-}
 return yield* run(args).pipe(
-  Effect.provideService(CheckSelection, selection)
+  Effect.provideServiceEffect(
+    CheckSelection,
+    Effect.all(
+      { files: fromCurrentDirectory(args.paths), traits: fromCurrentDirectory(args.trait) },
+      { concurrency: "unbounded" }
+    )
+  )
 )
```
