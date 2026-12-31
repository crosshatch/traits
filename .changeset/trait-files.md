---
"traits": patch
---

Traits can be kept anywhere in the repository: the `.md` files directly in any
directory whose name ends in `traits`, such as `.agents/traits/` or
`pkg/api.traits/`. Only files Git tracks or would track are found.

A trait's frontmatter holds `name`, `purpose`, `subject` and `assertion`. `path`
globs and `content` regular expressions limit the files it is checked against. A
trait without an `assertion` only guides. Trait files are checked like any other
file, so a trait whose `path` matches trait files, a metatrait, checks how
traits are written. A check validates every trait file before asking the model
anything and exits with 3 when one is invalid.
