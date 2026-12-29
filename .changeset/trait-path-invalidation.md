---
"traits": patch
---

The decision model is given the path of each trait file along with the trait's
subject, assertion, purpose and body, and a saved decision is keyed by that path
too. Moving or renaming a trait file asks the model again about every file the
trait applies to and ends its dismissals. Decisions saved before this change are
not reused, so the first check after upgrading asks about every pair again.
