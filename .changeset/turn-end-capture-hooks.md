---
"traits": minor
---

Enforce trait capture from the harness when a turn ends, so it no longer depends
on the agent choosing to call Traits. An OpenCode plugin (`traits/opencode`) and
a Claude Code `Stop` hook (`traits hook claude-code-stop`) check each finished
turn. When the turn made no `derive_trait` call, they draft capture candidates
from its user messages and, if there are any, send the agent back with them.
Each turn gets at most one follow-up, subagent sessions are skipped, and nothing
is sent when nothing is drafted. Drafting uses one language-model request per
turn. `traits capture` exposes the same drafting for other agents: it reads
`{"userMessages": [...]}` from stdin and prints `{ candidates, message }`.

Saving a trait no longer fails when `.agents/traits` was removed while the
server was running. The directory is recreated before the write.
