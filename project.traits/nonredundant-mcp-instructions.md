---
name: nonredundant-mcp-instructions
path: packages/traits/Mcp/**/*.ts
subject: MCP tool descriptions and the server instructions shared by all tools.
assertion: Behavioral guidance that applies across tools is stated once in the shared server instructions, not as a full workflow repeated in every tool description. A tool description covers what the tool does, which input qualifies, how to map a workflow step to its arguments and how to read each result. Recovery steps for a failure are given with the error or result that reports it, not in the description. Shortened text keeps every approval requirement, scope restriction, outcome interpretation and remediation or recovery obligation. One sentence in a description saying when to call that tool conforms even when the server instructions say it too, because some clients do not show server instructions, and so does one sentence guarding an approval requirement.
purpose: Tool descriptions and server instructions are loaded into every agent's context. Stating shared guidance once reduces that overhead without losing guidance the agent needs.
---

Violation: "On stale approval, propose again." in a tool description, when the stale-approval error already says to propose the edit again.

Conforming: "pass all their paths in one call and omit traits" maps a workflow step to arguments, and "Never write trait files yourself to bypass this tool" guards an approval requirement.
