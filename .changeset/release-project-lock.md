---
"traits": patch
---

Traits releases its project lock when the database is busy. Before, a release
that met another process writing to the database was dropped, so commands that
needed the lock waited until the process that held it exited. A release now
tries again. If it never succeeds, the command keeps its result and warns on
standard error that the lock is still held.
