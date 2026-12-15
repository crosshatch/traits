---
"traits": patch
---

Require Effect 4.2.0 or later. Restore `check_traits` exclusions and skip
`.git`, `.worktrees`, and `node_modules` even with Git filtering disabled. Check
matched paths and symlink targets before reading files or calling the decision
model.
