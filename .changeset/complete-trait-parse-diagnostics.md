---
"traits": patch
---

Report every unparseable trait file in one `TraitParseError` instead of only the
first, with concise per-file diagnostics. The recovery instructions now include
the installed traits version and the installed trait format as JSON Schema
generated from the schema itself. They also warn about version skew: when files
use a newer format than the installed server supports, agents are told to update
the traits package and restart the MCP server rather than rewriting the files.
