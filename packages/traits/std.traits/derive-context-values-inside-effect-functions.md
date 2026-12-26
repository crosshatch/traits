---
name: derive-context-values-inside-effect-functions
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect functions whose parameters carry values, such as configuration, resolved files or service-backed lookups, that the function could get by yielding services from its own context. Exclude a tagged service instance passed as an argument so the caller can select it, which provide-selected-services-at-call-site covers.
assertion: The function yields the relevant services and derives these values itself. Its parameters are limited to inputs the caller decides, such as a dryRun flag. A value that different callers deliberately vary, such as a filter that each caller chooses, is a real input and stays a parameter.
purpose: Signatures carry only real decisions, so callers don't gather and pass along data the function can read from its context.
---

```diff
-export const prune = Effect.fn("Store.prune")(function* ({ files, dryRun }: {
-  readonly files: ReadonlySet<string>
-  readonly dryRun: boolean
-}) {
+export const prune = Effect.fn("Store.prune")(function* ({ dryRun }: { readonly dryRun: boolean }) {
+  const files = yield* Workspace.files
```
