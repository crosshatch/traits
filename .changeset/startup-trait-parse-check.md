---
"traits": patch
---

Check stored traits when the MCP server starts. If any trait file cannot be
parsed, the server instructions now begin with the full `TraitParseError`
recovery diagnostic, so agents can offer repairs before the first tool call
fails. Files that share a diagnostic are listed together under one copy of it,
and tool errors caused by a `TraitParseError` no longer append a stack trace.
