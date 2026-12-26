---
"traits": patch
---

`traits.journal` is now opt-in. Nothing is recorded until
`traits journal enable` is run, and `traits journal status` says whether it is
on. `traits journal disable` turns it off and deletes `traits.journal` from the
checkout after asking for confirmation, or without asking when given `--yes`.
The setting lives in a new `settings` table of the main working tree's
`traits.sqlite`, which existing databases have to be migrated to hold.
