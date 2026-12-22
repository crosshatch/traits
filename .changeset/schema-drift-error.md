---
"traits": patch
---

Refuse an existing `traits.sqlite` whose schema differs from the current one in
any way, not only by missing columns. The error names the file and shows the
current schema, the schema of the file and the statements that would reconcile
them, so an agent can migrate the store in place and keep past evaluations.
`DatabaseErrorReason` replaces `MissingColumns` with `SchemaDrift`.
