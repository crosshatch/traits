---
name: derive-context-values-inside-effect-functions
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect functions whose parameters carry values, such as configuration, resolved files or service-backed lookup functions, that the function could obtain by yielding services from its own context.
assertion: The function yields the relevant services and derives these values itself. Its parameters are limited to inputs the caller decides, such as a dryRun flag.
purpose: Keep signatures limited to real decisions, so that callers do not assemble and pass along data the function can read from its context.
---

```diff
-export const assessments = Effect.fn("Database.Prune.assessments")(function* ({ model, files, dryRun }: {
-  readonly model: DecisionModel
-  readonly files: ReadonlySet<string>
-  readonly dryRun: boolean
-}) {
+export const assessments = Effect.fn("Database.Prune.assessments")(function* ({ dryRun }: { readonly dryRun: boolean }) {
+  const { models } = yield* CurrentTraitsConfig
+  const inputs = yield* Input.InputResolver
+  const files = yield* inputs.paths
```
