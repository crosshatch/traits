---
name: model-tables-for-the-domain
path: packages/traits/Tables/**/*.ts
subject: Drizzle table and column definitions for the Traits SQLite database.
assertion:
  Tables, columns and their names fit the use cases, lifecycle and domain types
  they store. Nothing is kept, duplicated or worked around only to preserve an
  earlier schema. Restructure existing tables when that models the domain better
  than adding beside them.
purpose:
  The project is evergreen and needs no schema compatibility, so the database
  should stay the clearest model of the domain.
---
