---
name: table-namespace-and-relations-barrel
path: packages/traits/**/*.ts
content:
  - Tables/
  - defineRelations
  - from "drizzle-orm/sqlite-core"
subject: How a directory of drizzle-orm table definitions, such as packages/traits/Tables/, exports its tables and relations, and how modules that query them name the tables.
assertion: T.ts in the tables directory re-exports every table file with export * from "./<table>.ts". Relations over those tables are defined once, in relations.ts, with defineRelations over the T namespace. index.ts exports the namespace with export * as T from "./T.ts" and the relations with export * from "./relations.ts". Modules outside the directory refer to tables through the namespace, as T.<table>, and use the shared relations. They do not define relations of their own.
purpose: A reader recognises a table reference by its T. prefix in any module, and a relation changed in relations.ts changes for every query, where relations defined per module can disagree about the same tables.
---

```ts
// Tables/T.ts
export * from "./assessments.ts"
export * from "./models.ts"

// Tables/relations.ts
import * as T from "./T.ts"
export const relations = defineRelations(T, (r) => ({ ... }))

// Tables/index.ts
export * as T from "./T.ts"
export * from "./relations.ts"
```

```diff
-db.select().from(models)
+db.select().from(T.models)
```

Which file a table or T is imported from is covered by import-other-directories-through-barrels, including its exception for import cycles.
