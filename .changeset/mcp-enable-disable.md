---
"traits": patch
---

The MCP server has `disable` and `enable` tools. `disable` turns Traits off for
a repository and its worktrees, hiding every tool but `enable`, and stays off
across MCP restarts. Ask the agent for trait checking to turn it back on. The
CLI is unaffected.
