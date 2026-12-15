---
"traits": minor
---

Upgrade `effect` and `@effect/platform-node` to `^4.2.0` before updating Traits.
Restore `check_traits` exclusions and skip `.git`, `.worktrees`, and
`node_modules` even with Git filtering disabled. Check matched paths and symlink
targets before reading files or calling the decision model.
