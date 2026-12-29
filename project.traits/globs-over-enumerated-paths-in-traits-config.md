---
name: globs-over-enumerated-paths-in-traits-config
path: traits.json
subject: Path pattern lists in traits.json, such as exclude, that name two or more files of one directory individually.
assertion: "Files that one glob selects exactly are listed as that glob, such as packages/traits/*.md, instead of one entry per file. The glob is no broader than the files meant: a pattern such as packages/traits/* that would also take in source files is not a substitute. Entries that no common pattern covers without catching other files stay listed individually."
purpose: One pattern states the intent and keeps covering files of the same kind as they are added, where an enumeration has to be extended by hand.
---

```diff
-"exclude": ["packages/traits/CHANGELOG.md", "packages/traits/README.md", "packages/traits/SETUP.md", "prev/**"]
+"exclude": ["packages/traits/*.md", "prev/**"]
```
