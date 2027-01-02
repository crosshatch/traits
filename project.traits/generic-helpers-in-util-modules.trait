---
name: generic-helpers-in-util-modules
path: packages/traits/**/*.ts
subject: Helpers defined inside a domain module of packages/traits whose logic doesn't depend on that domain, such as generic SQL fragment builders and schema, string or collection utilities.
assertion: Such a helper isn't kept private to the domain module. It lives in a module under packages/traits/util/, for example SqlUtil.ts beside ProcessUtil.ts and ContextUtil.ts, and domain modules import it from there, even when the domain module is its only current consumer. Helpers that reference domain tables, columns, types or rules stay in their domain module.
purpose: Makes domain-neutral logic easy to find and reuse, so other modules don't rewrite the same helper.
---

```diff
 // packages/traits/Comparison/ComparisonStore.ts
-const excluded = (column: Column) => sql`excluded.${sql.identifier(column.name)}`
+import * as SqlUtil from "../util/SqlUtil.ts"
-  relation: excluded(T.comparisons.relation),
+  relation: SqlUtil.excluded(T.comparisons.relation),
```
