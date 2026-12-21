---
"traits": minor
---

Add the `reflect` MCP tool to screen short interaction summaries for reusable
project conventions. Confident matches run the configured read agent to draft
one trait, billed separately. Reflection validates the proposal and asks for
approval through an MCP form before `evolve` records the trait. Clients without
form support ask directly. Set `"elicitation": "client"` in `traits.json` to use
the agent’s question UI for both trait adoption and allowance prompts.

Declining an allowance prompt hides `evaluate` and `reflect` across worktrees
and MCP restarts. Idle clients receive tool list updates when the shared
allowance changes or usage expires. Use `setAllowance` or set a limit in the CLI
to resume.

For existing databases, follow “Check the local databases” in `docs/SETUP.md`
before starting Traits. Setup preserves refusals and asks for a new USD limit
when the previous allowance was a positive token count.
