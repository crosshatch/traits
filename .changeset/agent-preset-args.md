---
"traits": minor
---

`agent` in `traits.json` accepts
`{ "preset": "...", "args": [...], "timeout": "..." }`, which runs a preset with
extra arguments after its shared ones and an optional time limit. Use it to pass
an agent its own flags, such as a model.

The GitHub Action no longer installs or configures OpenCode. Its `agent-model`
input is replaced by `agent` (a preset name), `agent-args` (extra arguments, one
per line) and `agent-timeout`, which replace the workspace's agent setting for
the run. Install the agent in an earlier workflow step, and set its model
through its own configuration or through `agent-args`.
