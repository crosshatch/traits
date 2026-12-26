---
"traits": patch
---

Keep `.env` files out of checks and honor a pause on paid MCP work when
comparing proposed traits. Checks stop when the comparison allowance runs out
and reuse saved comparisons on retry. Unanswered pairs make a check incomplete.
Automatic resolution requires replacements.

MCP clients should pass each approved adoption to `evolve` unchanged, including
the new `expected` file versions. Traits refuses overlapping proposals and
rejects an approved edit if its inputs have changed.
