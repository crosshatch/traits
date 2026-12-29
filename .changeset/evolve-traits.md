---
"traits": patch
---

Use the MCP tool `evolve` with existing names in `before`, complete replacements
in `after`, and a `reason`.

`--fix-uncertain` now uses the agent's read arguments and expects a JSON array
of proposals with a name, reason and revised subject or assertion. Traits
validates and applies the proposals.
