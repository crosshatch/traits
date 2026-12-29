---
"traits": patch
---

`traits check` and the MCP server check the files Git tracks or would track in
the repository. `include` in `traits.json` narrows them to the files and
directories its globs match, and `exclude` wins over it. A pattern ending in
`/`, such as `src/`, matches everything under that directory. Files that
`.gitignore` ignores are always left out, so the `excludeGitignored` setting is
gone. Files named `.env`, `traits.sqlite` or `traits.sqlite-*` are never
checked, even when Git tracks them.
