---
"traits": patch
---

Decision model spending is capped by a rolling seven-day USD allowance, counted
at the costs the provider reports. The CLI and MCP share the limit and usage
across worktrees in the main checkout's `traits.sqlite`. Set the limit with
`traits check --allowance 2.50` or `traits allowance set --usd 2.50`, and
inspect it with `traits allowance status`. The first run needs a limit:
interactive CLI runs ask for one, and can raise it when checks run out of funds,
while an agent sets it with the `setAllowance` MCP tool after asking you.
In-flight requests may exceed the limit, and agent costs are separate.

`-1` removes the limit while usage is still tracked. `0` blocks spending and
turns Traits off, hiding every MCP tool but `setAllowance` across worktrees and
MCP restarts. Ask the agent for trait checking, or set a limit in the CLI, to
turn it back on.

The `openai` and `cloudflare` providers report no prices, so a limit above zero
cannot cap them: Traits refuses to spend under one and asks for
`traits allowance set --usd -1` or an `openrouter` model. Only verbose summaries
show token counts.
