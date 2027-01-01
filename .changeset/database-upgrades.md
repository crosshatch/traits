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
- An upgrade stops with an error, leaving the database as it was, when other
  Traits processes keep writing to it while the copy is taken.
