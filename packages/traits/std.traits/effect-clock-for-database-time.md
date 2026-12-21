---
name: effect-clock-for-database-time
path: "**/*.{ts,tsx,mts,cts}"
subject: Effect code that uses the current time in database queries, writes or schema defaults, including SQL and non-SQL databases.
assertion: Read the current time with Clock.currentTimeMillis in application code and pass the timestamp or a derived value to the database. Reuse values supplied by a caller using that clock. Avoid database clock functions, server-generated current timestamps and Date.now().
purpose: Let TestClock control stored timestamps and time-sensitive decisions such as when usage expires from a rolling allowance window.
---

```diff
-const active = sql`created > unixepoch('now', 'subsec') * 1000 - ${windowMs}`
+const now = yield* Clock.currentTimeMillis
+const active = sql`created > ${now - windowMs}`
```
