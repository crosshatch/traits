---
"traits": patch
---

When your agent's session starts, Traits fetches the submodules that hold
reviewed traits and has the agent tell you when one is behind its repository,
and how many trait files changed. A submodule is compared with the branch
`.gitmodules` names for it, or with the default branch of its repository.
Nothing is checked out until you ask.
