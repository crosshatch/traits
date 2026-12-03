---
"traits": minor
---

Reshape traits as `name`, optional `subject`, optional `assertion`, `purpose`,
and an optional Markdown `body`, with each field a branded schema. The subject
now describes in plain language what to match and what not to match, absorbing
the former `applicability`; `requirement` becomes `assertion`, and `context`
becomes `body`. Existing trait files using `requirement`, `applicability`, or
`context` fail to parse with a `TraitParseError` that guides migration.

**Breaking:** upgrade existing stores with `traits migrate` (preview with
`--dry-run`), then restart the MCP server.
