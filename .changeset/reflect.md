---
"traits": minor
---

Add the `reflect` MCP tool to screen interaction summaries for reusable project
conventions. Confident matches run the configured read agent, billed separately,
to draft one trait per distinct practice. Reflection validates the drafts. The
`proposeTraits` tool then asks for approval of up to four traits through one MCP
form, with a checkbox per trait, before `evolve` records each adopted trait.
Clients without form support ask directly. Set `"elicitation": "client"` in
`traits.json` to use the agent’s question UI for both trait adoption and
allowance prompts.

Declining an allowance prompt hides `evaluate` and `reflect` across worktrees
and MCP restarts. Idle clients receive tool list updates when the shared
allowance changes or usage expires. Use `setAllowance` or set a limit in the CLI
to resume.

For existing databases, follow “Check the local databases” in `docs/SETUP.md`
before starting Traits. Setup preserves refusals and asks for a new USD limit
when the previous allowance was a positive token count.
