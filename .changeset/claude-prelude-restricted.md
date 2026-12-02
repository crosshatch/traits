---
"traits": patch
---

Run Claude Code prelude agents in restricted mode. `docs/preludes.md` now adds
`--restricted` to the read-only arguments for Claude Code. Without it, the allow
rules in the user's own Claude Code settings also let commands run, so the
configured allowlist did not limit the agent.
