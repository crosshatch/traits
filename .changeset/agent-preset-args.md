---
"traits": patch
---

`agent` in `traits.json` names the agent Traits starts for preludes and
`traits check --review`. It only reads and never edits files. It is a preset
name, `opencode`, `claude` or `codex`, or
`{ "preset": "...", "args": [...], "timeout": "..." }`, which runs a preset with
extra arguments and an optional time limit, such as to pass the agent a model.
Any other harness is a custom command,
`{ "command": "...", "args": [...], "timeout": "..." }`. The prompt goes to
standard input unless a standalone `{prompt}` argument takes its place.
