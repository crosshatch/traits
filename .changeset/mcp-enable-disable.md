---
"traits": patch
---

The MCP server has `disable` and `enable` tools. `disable` turns Traits off for
a repository and its worktrees, hiding every tool but `enable`, and stays off
across MCP restarts. Ask the agent for trait checking to turn it back on. The
CLI is unaffected.

Traits does not cap what the decision model spends. Set a spending limit with
your model provider. `traits check` and `traits tensions` end with what the
run's own requests cost, as far as the provider reports it: `openrouter` reports
a price, while `openai` and `cloudflare` report only token counts, which
`--verbose` shows.
