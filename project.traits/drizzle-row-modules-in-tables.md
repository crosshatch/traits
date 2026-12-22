---
name: drizzle-row-modules-in-tables
path: packages/traits/**/*.ts
content: \$infer(?:Select|Insert)|from "drizzle-orm/sqlite-core"
subject: Modules in packages/traits that define drizzle-orm tables or relations, or that convert drizzle row types (`$inferSelect`, `$inferInsert`) to or from domain values. Exclude tests and modules that only query the tables, such as stores.
assertion: The module lives in packages/traits/Tables/.
purpose: Keep code tied to drizzle-orm's table and row shapes in one place.
---
