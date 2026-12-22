---
"traits": patch
---

`traits prune` deletes every saved assessment that an evaluation of the current
checkout would not reuse: those of files that are no longer checked, of traits
that no longer exist, of decision models other than the configured one and of
earlier versions of files and traits. `--dry-run` prints the counts without
deleting anything.
