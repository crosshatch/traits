---
"traits": patch
---

`evaluate` first checks that `traits.json` can be read. When it is missing or
not valid, it exits with 3 and says what is wrong, with the JSON Schema to
correct it against, so that an agent can fix the setup. `traits.json` may name
its `$schema`.
