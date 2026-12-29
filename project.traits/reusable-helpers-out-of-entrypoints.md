---
name: reusable-helpers-out-of-entrypoints
path:
  - action/**/*.ts
  - packages/traits/Cli/main.ts
subject: Helpers defined in an entrypoint, such as action/main.ts, that wrap or adapt a traits package operation without depending on the entrypoint's own concerns.
assertion: Such a helper doesn't stay in the entrypoint. Fold the adaptation into the operation itself when it is the operation's only use, or move the helper into the related package module, for example under packages/traits/Local/ for local database work. Only helpers that depend on the entrypoint's own concerns stay, such as CI configuration, environment variables or the run's temp directories.
purpose: Keeps reusable logic where other callers can find and reuse it, instead of rebuilding the same glue in each entrypoint.
---

```diff
 // action/main.ts
-const copyFrom = (file: string) =>
-  Database.Database.use((db) =>
-    Local.copyAssessments(file).pipe(Effect.provideService(SqliteClient.SqliteClient, db.$client))
-  )
+// Local.copyAssessments now takes its client from Database itself.
+yield* Local.copyAssessments(source)
```
