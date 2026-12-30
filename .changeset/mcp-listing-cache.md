---
"traits": patch
---

Each CLI command and MCP tool call now asks Git which files the project holds
once, with its preflight, and reuses the answer. A `check` or `dismiss` tool
call used to ask four times and an `evolve` call three. The listing is taken
again after a call saves trait files or rulings, and after the user answers an
`acquire` form. Calls are faster, most of all on Windows, where starting a Git
process is slow.
