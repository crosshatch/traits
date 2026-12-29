---
"traits": patch
---

The repository is also a GitHub Action, used as `crosshatch/traits@v0`, that
checks a repository against its traits. It saves its decisions as a workflow
artifact that later runs restore, so a run pays only for the files and traits
that changed. The action is a thin wrapper around the CLI: it runs the `traits`
the repository has installed, or installs the release its own revision belongs
to, and `version` names another. `allowance` is its spending limit in USD per
run. `review` has the agent that `traits.json` configures review suspicions. The
action does not install an agent, so install it in an earlier workflow step.
`cache` and `cache-key` control the saved decisions.
