---
"traits": patch
---

The MCP `check` tool's reply carries `next`, a list with one step for each kind
of result its report holds: suspicions, contradictions, uncertain matches and
incomplete checks. The step for suspicions tells the agent to fix or dismiss
each one and check again until none remain. The `dismiss` tool's reply carries
`next` for the reasons it rejected entries for. The descriptions of `check`,
`dismiss` and `acquire` no longer repeat these steps.
