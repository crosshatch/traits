---
"traits": patch
---

`traits evaluate --after confirm` reviews reported violations with a read-only
agent. `--after fix` also allows edits and verifies changes. Both modes stream
agent output unchanged and use the decision model to extract explicit disputes
from stdout within the evaluation budget. MCP clients can use the new `dispute`
tool directly. Cached assessments retain the original score and the agent's
reason until the file or trait changes.
