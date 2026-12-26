---
"traits": minor
---

Move each deviation's `id` and `dismissible` under `metadata`. Compact MCP
`check` results list them as `deviations[].metadata`. In verbose results and
`inspect` snapshots, a `Deviation` finding has them at
`finding.verdict.metadata`.
