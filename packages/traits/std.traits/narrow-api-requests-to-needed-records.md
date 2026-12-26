---
name: narrow-api-requests-to-needed-records
path: "**/*.{ts,tsx,mts,cts,js,mjs,cjs}"
subject: Code that requests records from a remote API, such as list endpoints, paginated streams or queries, and then selects a subset of the results.
assertion: The request asks for only the records the code needs, using the endpoint's filtering, sorting or limit parameters. Where the endpoint cannot express the selection, the code stops reading as soon as it has what it needs instead of collecting every page and selecting afterwards.
purpose: Fetching records the code throws away wastes requests, bandwidth and rate limit, and gets slower as the data grows.
---

```diff
-const runs = yield* listRuns.items({ owner, repo, per_page: 100 }).pipe(Stream.runCollect)
-const latest = Array.findFirst(runs, ({ status }) => status === "completed")
+const latest = yield* listRuns.items({ owner, repo, status: "completed", per_page: 1 }).pipe(Stream.runHead)
```

Not a deviation: reading every record because the answer depends on all of them and the endpoint offers no parameter for it, such as finding the newest item in a list the API returns in no dependable order.
