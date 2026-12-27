---
name: guard-writes-that-depend-on-reads
path: "**/*.{ts,tsx,mts,cts}"
subject: Database writes that insert or update a row based on that row's state or existence, read in an earlier separate statement. Exclude reads used only for a response that the write does not depend on, and reads and writes inside one transaction that holds the write lock from its start.
assertion: "Make the write itself enforce what was read: update with a condition on the expected prior state, use an upsert or onConflict clause, take a row lock, or claim the row and check the affected-row count. Otherwise read and write inside a transaction that holds the write lock from its start."
purpose: Another process can change the row between the read and the write. A guarded write keeps the check and the change atomic, so concurrent writers cannot overwrite each other's changes.
---

```diff
-const row = yield* db.select().from(T.allowance).where(eq(T.allowance.id, id))
-if (row[0]?.limit === expected) yield* db.update(T.allowance).set({ limit }).where(eq(T.allowance.id, id))
+const updated = yield* db
+  .update(T.allowance)
+  .set({ limit })
+  .where(and(eq(T.allowance.id, id), eq(T.allowance.limit, expected)))
+  .returning()
+if (Array.isReadonlyArrayEmpty(updated)) return yield* AllowanceChangedError.make({})
```
