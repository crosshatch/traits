---
"traits": patch
---

`evaluate` first checks that `traits.json` and `traits.state` can be read. When
`traits.json` is missing, or either file is not valid, it exits with 3 and says
what is wrong with each, with the JSON Schema to correct it against, so that an
agent can fix the setup. `traits.json` may name its `$schema`.
