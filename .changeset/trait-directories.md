---
"traits": patch
---

Traits can be kept anywhere in the repository: the `.md` files directly in any
directory whose name ends in `traits`, such as `.agents/traits/` or
`pkg/api.traits/`. Only files Git tracks or would track are found. A check
validates every trait file before asking the model anything and exits with 3
when one is invalid.
