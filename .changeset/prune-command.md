---
"traits": patch
---

`traits prune` deletes every saved assessment and trait comparison that a check
of the current checkout would not reuse: those of files that are no longer
checked, of decision models other than the configured one, of earlier versions
of files and of criteria that no trait holds now. `--dry-run` prints the counts
without deleting anything.
