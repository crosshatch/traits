---
name: drizzle-row-modules-in-tables
path: packages/traits/**/*.ts
content: \$infer(?:Select|Insert)|from "drizzle-orm/sqlite-core"
subject: Modules that define drizzle-orm tables or relations, or convert drizzle row types (`$inferSelect`, `$inferInsert`) to or from domain values. Exclude tests and modules that only query the tables, such as stores.
assertion: The module lives in packages/traits/Tables/.
purpose: A change to a table's shape, or to drizzle-orm itself, is confined to one directory, and the rest of the package works with domain values instead of row types.
---
