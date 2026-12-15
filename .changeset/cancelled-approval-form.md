---
"traits": patch
---

Keep `derive_trait` usable when an MCP client cancels or fails its approval
form. The tool now returns `ApprovalRequired` instead of an internal error, so
the agent can ask in conversation and retry with `approved: true`.
