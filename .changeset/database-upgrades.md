---
"traits": patch
---

Make upgrades of the local database safer and `traits prune` faster on large
databases:

- Before it upgrades a database that holds decisions, Traits saves a copy of it
  in its data directory, outside the repository, and keeps only the copy from
  the last upgrade. A failed upgrade still leaves the database as it was, and
  its error now says where the copy is.
- `SETUP.md` tells an agent how to repair a database from that copy.
- Unused decision models are found through an index. Adding it upgrades the
  database, which earlier releases can then no longer open.
- The database now refuses values Traits cannot read back: relations and
  probabilities out of range, segments with part of a position, two segments at
  one place and settings rows other than the one it uses. The upgrade drops
  saved rows that break these rules, which Traits already ignored or failed on.
- `traits check --snapshot`, `traits baseline --snapshot` and `traits pull` copy
  decisions a page at a time instead of one statement for each.
- A command started while another is upgrading a large database waits for it
  instead of failing after five seconds.
- An upgrade stops with an error, leaving the database as it was, when other
  Traits processes keep writing to it while the copy is taken.
