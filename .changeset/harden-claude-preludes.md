---
"traits": patch
---

Harden the prelude agent. The task's instructions now go to the agent on
standard input, not as its last argument. When the agent prints a result as
`claude -p` does, Traits reads the last result, also from `--verbose` or
`stream-json` output. A result that reports an error (`is_error`, or a `subtype`
other than `success`) leaves the trait not assessed. An agent that runs past
`timeoutSeconds` is stopped with every process it started, and killed one second
later if it does not exit. `docs/preludes.md` shows read-only arguments for
Claude Code.
