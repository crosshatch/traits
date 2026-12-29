---
"traits": patch
---

The repository is also a GitHub Action, used as
`crosshatch/traits@<commit-sha>`, that checks a repository against its traits.
Pinned to the commit of a release, it runs the published package of that
release. It saves its decisions as a workflow artifact that later runs restore,
so a run pays only for the files and traits that changed. `allowance` is its
spending limit in USD per run. `review` has the agent review suspicions, with
`agent`, `agent-args` and `agent-timeout` replacing the agent setting of
`traits.json` for the run. The action does not install an agent, so install it
in an earlier workflow step. `cache` and `cache-key` control the saved
decisions.
