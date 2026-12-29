---
"traits": patch
---

`traits check` and the MCP server never check `traits.sqlite` or the
`traits.sqlite-*` files beside it, in any directory, even when Git tracks them
or no `.gitignore` rule covers them.
