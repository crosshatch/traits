---
"traits": patch
---

Reuse saved segment boundaries when baselining, pruning, or dismissing findings
so unchanged files can skip parsing and tokenization. Checks can also reuse
boundaries saved by a baseline.
