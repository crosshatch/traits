---
name: use-imported-sql-directly
path: packages/traits/**/*.ts
content: Database\.run\(
subject: Reylo SQL files supplied as fixed arguments to Database.run in the traits package.
assertion: Pass the imported SQL to Database.run at the use site when the only abstraction would be a name for that query and its parameters. Keep operations that coordinate writes or interpret results.
purpose: Keep the query and its inferred input types visible to callers without duplicating them in a store API.
---
