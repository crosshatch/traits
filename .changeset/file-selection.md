---
"traits": patch
---

`traits check` and the MCP server check the files Git tracks or would track in
the repository, narrowed by `include` and `exclude` in `traits.json`, and take
traits from among those files and from those `traits-lock.json` enables. Files
that `.gitignore` ignores are always left out, and the `gitignore` setting is
gone.
