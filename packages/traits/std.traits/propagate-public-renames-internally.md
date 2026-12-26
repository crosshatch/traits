---
name: propagate-public-renames-internally
subject: Changes that rename a public command, tool or other user-facing term.
assertion: When a public name is renamed, the matching internal modules, files, types, functions, tool names, tests and prose are renamed to the new term in the same change. The old term is not kept internally.
purpose: Keeping internal names in line with the public term keeps the codebase on one vocabulary, so contributors do not have to translate between old and new names.
---

For example, renaming a `build` command to `compile` also renames `commands/build/` to `commands/compile/`, the `Build` module to `Compile` and the `build` tool to `compile`.
