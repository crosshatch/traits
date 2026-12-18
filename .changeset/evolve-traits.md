---
"traits": patch
---

Use the MCP tool `evolve` with existing names in `before`, complete replacements
in `after`, and a `reason`. Commit the append-only `traits.journal` with the
trait files. It preserves intermediate definitions and reasons even when
the branch is squash merged.

`--fix-inconclusives` now uses the agent's read arguments and expects a JSON
array of proposals with a name, reason and revised subject or assertion.
Traits validates and applies the proposals and journals each change.
