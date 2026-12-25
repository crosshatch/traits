---
"traits": patch
---

Traits checks npm for updates in the background. When the cached release is
later than the version running, `check` says which version to update to on
standard error, and the MCP server says so in its instructions, and both carry
on with the checks. A slow registry never delays a command.
