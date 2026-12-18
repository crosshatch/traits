---
"traits": patch
---

`traits evaluate --fix` now sends violations and trait guidance to the
configured agent for one non-interactive editing pass. It then verifies the result
with the remaining evaluation budget and exits based on that check.
During editing, the CLI reports elapsed time and, for the Claude preset, tool
call counts. It compares violation counts before and after verification.
