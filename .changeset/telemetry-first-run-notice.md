---
"traits": patch
---

Say on standard error, the first time Traits runs for a user account, that it
reports anonymous usage and how to turn that off.

Telemetry now reports which agent called an MCP tool, as `traits.mcp.client`:
one of a fixed list such as `claude-code` or `cursor`, or `other`. The name the
client sent is never reported.
