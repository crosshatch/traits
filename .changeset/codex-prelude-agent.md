---
"traits": patch
---

Carry out preludes with Codex. Set `kind` to `codex` under `prelude` in
`traits/config.json`, and Traits runs `codex exec` with `--json`,
`--output-last-message` and the task on standard input. What the task found is
Codex's last message, and the tokens it used come from its `turn.completed`
event. The trait is not assessed when Codex exits with an error, does not finish
its turn, or writes no last message. `docs/preludes.md` shows read-only
arguments for Codex.
