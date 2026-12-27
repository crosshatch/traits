---
name: no-external-work-inside-database-transactions
path: "**/*.{ts,tsx,mts,cts}"
content: "[Tt]ransaction"
subject: Bodies of database transactions, such as Database.transaction, withTransaction or db.transaction, including effects they call. Exclude external work done before the transaction starts or after it commits.
assertion: The transaction body only reads and writes the database. It makes no HTTP, SDK or model-provider call, sends no message, spawns no process, and does not sleep or retry with backoff.
purpose: A transaction holds a database lock, and SQLite takes the write lock as soon as it starts, so slow or retried external work inside one blocks every other writer for its whole duration.
---

```diff
-yield* Effect.gen(function* () {
-  const answer = yield* model.decide(question)
-  yield* save(answer)
-}).pipe(Database.transaction)
+const answer = yield* model.decide(question)
+yield* save(answer).pipe(Database.transaction)
```
