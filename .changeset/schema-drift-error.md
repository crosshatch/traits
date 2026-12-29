---
"traits": patch
---

Traits refuses an existing `traits.sqlite` whose schema differs from the current
one. The error names the file and shows the current schema, the schema of the
file and the statements that would reconcile them, so an agent can migrate the
store in place and keep past checks. `SETUP.md` has the procedure under "Check
the local databases".
