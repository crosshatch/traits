---
"traits": patch
---

Traits keeps its decisions in a local SQLite database, `traits.sqlite`, at the
root of the main checkout, which linked worktrees share. Keep `traits.sqlite`
out of version control. Each decision is saved as the model returns it, so an
interrupted run keeps what it completed and the next run asks only for the rest.

A decision is saved under the file's path and content, the trait's criteria,
which are its subject, assertion, purpose and body, and the configured
`provider/model`. Decisions for earlier versions of a file, trait or model are
kept, so switching back to one does not ask again. Moving or renaming a trait,
changing its filters, or taking the same trait from another place such as a
submodule keeps its saved decisions and dismissals.
