---
"traits": patch
---

`docs/SETUP.md` is written so that it can be handed to a coding agent, and has a
section on coming from an earlier release: what each setting of `traits.ts`
becomes in `traits.json`, how to rewrite traits that have `requirement` and
`applicability`, and what can be removed. The setup check points to it. When
there is no `traits.json` but there is a `traits.ts`, or when traits still have
that frontmatter, `evaluate` exits with 3 and names the files.
