---
"traits": minor
---

Add the `reflect` MCP tool to screen interaction summaries for reusable project
conventions. Confident matches return instructions for the calling agent to
draft one trait per distinct practice. The `proposeTraits` tool then asks for
approval of up to four changes through one MCP form, with a checkbox per change,
before `evolve` records each adopted change. Clients without form support ask
directly. Set `"elicitation": "client"` in `traits.json` to use the agent’s
question UI for trait adoption.

A weekly limit of `0` turns Traits off, hiding every MCP tool but `setAllowance`
across worktrees and MCP restarts. Ask the agent for trait checking, or set a
limit in the CLI, to turn it back on.

For existing databases, follow “Check the local databases” in `SETUP.md` before
starting Traits.
