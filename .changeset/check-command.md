---
"traits": patch
---

`traits check` checks the repository's files against its traits from the command
line, from any subdirectory. Paths and a repeatable `--trait` flag narrow one
run to some files and some traits. `--review` has the configured agent review
suspicions for false positives and dismiss the ones it confirms, without editing
files. `--verbose` shows every assessed segment with its scores. The command
exits with 0 when nothing is suspicious, 1 when a suspicion remains or traits
contradict each other, 2 when something could not be assessed and 3 when the
setup has to be fixed.

The CLI never edits code or traits. To have findings fixed, traits sharpened or
tensions resolved, ask your own agent, connected to the Traits MCP server, which
changes a trait only with your approval.
