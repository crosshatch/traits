---
name: typed-drizzle-queries-over-raw-sql
path: packages/traits/**/*.ts
content:
  - \.unsafe\(
  - sql\.raw\(
  - \b(?:INSERT INTO|SELECT|UPDATE|DELETE FROM|REPLACE INTO|insert into|select|update|delete from|replace into)\b
  - \b(?:CREATE|DROP|ALTER|create|drop|alter) (?:TABLE|INDEX|VIEW|TRIGGER|table|index|view|trigger)\b
subject: Code in packages/traits that builds SQL statements as strings, such as template literals or joined column lists passed to client.unsafe or sql.raw.
assertion: Database reads and writes use Drizzle's typed query builder and the project's table definitions wherever Drizzle's public API can express the operation, even when that means restructuring the operation, such as opening a second database and copying rows page by page instead of attaching it and copying with INSERT ... SELECT. Raw SQL strings are used only for operations with no typed Drizzle path, such as ATTACH, PRAGMA, reading sqlite_schema, or the statement callbacks that drizzle-kit's pushSchema requires.
purpose: Hand-built SQL strings lose type checking against the table definitions, so schema changes and typos surface only at run time. Drizzle's typed path keeps queries in step with the tables.
---
