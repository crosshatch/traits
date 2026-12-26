---
"traits": minor
---

Flatten findings in verbose MCP `check` results and `inspect` snapshots. Read
`finding._tag` instead of `finding.verdict._tag`. Read `id` and `dismissible`
directly on deviations and `reason` directly on dismissed or uncertain findings.
Compact check results are unchanged.
