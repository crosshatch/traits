---
name: warn-when-cleanup-fails-after-work
path: packages/traits/**/*.ts
content:
  - acquireUseRelease
  - acquireRelease
  - addFinalizer
  - Effect\.ensuring
  - Effect\.onExit
subject: Cleanup in the traits package that runs after an operation's work is done and can fail, such as releasing a project lock. Exclude tests.
assertion: When the cleanup still fails after any retries, it logs a warning that says what was left behind and what that affects, and the operation keeps the result of its work. The failure neither becomes the operation's error nor is silently ignored.
purpose: An error from cleanup reports finished work as failed, so a caller may repeat it or skip what follows. A silent failure leaves later problems, such as a lock that is never released, without an explanation.
---

```diff
 const release = deleteLock.pipe(
   Effect.retry({ times: 5, schedule: Schedule.exponential("25 millis") }),
-  Effect.ignore
+  Effect.catchTags({
+    DatabaseError: ({ message }) => Effect.logWarning(`Could not release the lock on ${key}. ${message}`)
+  })
 )
```
