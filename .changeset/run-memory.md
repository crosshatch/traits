---
"traits": patch
---

Keep `traits run` and `traits run --dry` within memory on large workspaces. A
run kept the check of every trait against every segment, including those that
did not apply, until it ended, and `--dry` kept its first walk while it made the
second, so a large workspace ran out of memory. A run now keeps only the checks
it prints, the violated and those not assessed, and counts the rest; `--dry`
keeps no checks. What is printed is the same. `--json` still prints, and keeps,
every check. `TraitRun.summarize` runs traits this way, and
`TraitRun.formatWith` prints its report with the totals it gives.
