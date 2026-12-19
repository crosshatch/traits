---
"traits": patch
---

Traits asks npm for the latest release when it starts. When that is later than
the version running, `evaluate` says which version to update to on standard
error, and the MCP server says so in its instructions, and both carry on with
the checks. Nothing is reported when npm does not answer within 3 seconds.
