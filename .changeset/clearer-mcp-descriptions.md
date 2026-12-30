---
"traits": patch
---

The MCP tool descriptions and server instructions are shorter and say each thing
once. Parameter schemas list each field once, and every tool rejects a parameter
it does not know instead of ignoring it. Every reply now gives its steps in
`next`: `reflect`, `proposeTraits`, `enable` and `disable` used `instructions`
before. A proposal the user turns down has the status `Declined` instead of
`Dismissed`.
