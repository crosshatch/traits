---
"traits": minor
---

Reshape traits as `name`, optional `subject`, required `assertion`, `purpose`,
and an optional Markdown `body`, with each field a branded schema. The subject
now describes in plain language what to match and what not to match, absorbing
the former `applicability`; `requirement` becomes `assertion`, and `context`
becomes `body`. Existing trait files using `requirement`, `applicability`, or
`context` fail to parse with a `TraitParseError` that instructs the agent to
migrate them, with the developer's consent.

**Breaking:** after upgrading, let your agent rewrite existing stores when
prompted, review the diff, then restart the MCP server.
