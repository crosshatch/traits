---
name: migrations-start-from-released-schemas
path: packages/traits/Database/migrations/**/migration.sql
subject: SQL migrations of the Traits database that alter, rebuild or drop tables, or carry data from one table or column to another.
assertion: "The tables, columns and data that the migration starts from were in a published stable release of Traits. A schema that existed only in preview builds or source checkouts gets no migration of its own: the unreleased migrations are regenerated as one, and unversioned preview databases are left untouched. Once a stable release has shipped a migration, its file and position are permanent. Append later changes, including data-only changes, because SQLite user_version counts the migrations already applied."
purpose: Every migration that ships is kept and run for good, so the package carries only the steps that users of a release need, while the few people on previews can migrate with the documented instructions.
---

Before 0.7 was released, one migration created an `allowances` table and the next dropped it. No release ever had that table, so both were replaced by a single `initial` migration:

```diff
-20261229222046_initial            CREATE TABLE `allowances` ...
-20261229231955_remove-allowances  DROP TABLE `allowances`
+20261230181852_initial            the current tables only
```
