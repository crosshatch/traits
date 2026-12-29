---
name: model-tables-for-the-domain
path: packages/traits/Tables/**/*.ts
subject: Drizzle table and column definitions for the Traits SQLite database.
assertion: Tables, columns and their names fit the use cases, lifecycle and domain types they store. No table or column duplicates data another holds, and no concept is split across tables where one table would model it. Compatibility with an earlier schema justifies none of these.
purpose: A schema bent to match an earlier one makes every store and query work around it. The project is evergreen and needs no schema compatibility, so that cost buys nothing.
---
