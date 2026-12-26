---
"traits": minor
---

The MCP `dismiss` tool now returns `rejected` entries with `id` and `reason`
instead of a separate `rejectionReasons` map. Unknown, expired, changed and no
longer applicable findings share the `Stale` reason. Accepted IDs are unchanged.
