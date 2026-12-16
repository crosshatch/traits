---
"traits": patch
---

`traits.json` takes a `whitelist` of globs for files to select even though the
default selection leaves them out. The default is the files Git tracks or would
track in the repository, which leaves out the contents of submodules;
`whitelist` adds them back, and `exclude` wins over it.
