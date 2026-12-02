---
"traits": patch
---

Prototype for discussion: a trait can name `data`, parts of the app's data model
such as `migration`, `writes`, `queries`, `model:Order` or `column:tenant_id`,
and is then only checked against segments that touch one of them. The data model
is mapped from the ORM code without asking a model: SQLAlchemy classes, Prisma
models and Drizzle tables, with their columns, foreign keys and relations, and
tenancy, soft-delete and status columns. A concept the code does not back is set
aside with a warning, and a trait none of whose concepts are backed is checked
as before. Reports and `--dry` count the checks left out this way.
