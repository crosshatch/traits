---
"traits": patch
---

`check`, `tensions` and `mcp` read the model's credentials from `.env` as well
as from the environment, looking in the current directory, then the workspace
root, then the root of the repository's main worktree. `--dotenv` names another
file, which must exist. A variable already set in the environment takes
precedence.
