---
"traits": patch
---

Keep trait files outside the repository being checked. When `TRAITS_DIRECTORY`
names a directory, it is used in place of `traits/` at the repository root, with
its `config.json` and `.cache` beside the trait files, so one collection of
traits and their remembered answers can serve every repository and worktree. A
`TRAITS_DIRECTORY` that does not exist is reported rather than falling back to
`traits/`, and a worktree using one reads no other checkout's answers, since
every worktree already shares that directory's.
