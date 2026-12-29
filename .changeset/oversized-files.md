---
"traits": patch
---

A file that holds more than 128 KiB is not checked unless the `oversized`
setting of `traits.json` covers it. `traits check` and the MCP `check` tool name
each file left out in a warning, so that a lockfile or a generated artifact
cannot spend the allowance by accident. Add such a file to `oversized` to check
it, or to `exclude` to leave it out. `traits baseline` leaves out the same
files.
