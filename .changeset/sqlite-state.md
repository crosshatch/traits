---
"traits": minor
---

Traits keeps its decisions in a local SQLite database, `traits.sqlite`, at the
root of each checkout. Keep `traits.sqlite` out of version control. Each
decision is saved as the model returns it, so an interrupted run keeps what it
completed and the next run asks only for the rest. Decisions for earlier
versions of a file, trait or model are kept, so switching back to one does not
ask again. A new linked worktree starts with a copy of the main working tree's
decisions. The GitHub Action caches a copy of that database holding only
decisions.
