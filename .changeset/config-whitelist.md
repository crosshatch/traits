---
"traits": patch
---

`traits.json` takes a `whitelist` of globs for places to take traits from even
though the selection leaves them out, such as a package in `node_modules`. Only
the trait files they match are added, nothing they match is checked, and
`exclude` wins over it.
