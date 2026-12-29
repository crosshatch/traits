---
"traits": patch
---

`traits pull` downloads the newest decisions that the GitHub Action saved for
the repository and adds them to the local `traits.sqlite`, so a local check
reuses them instead of asking the decision model again. It uses the GitHub CLI
and its sign-in. `--cache-key` selects the decisions of an action with a
`cache-key` other than `default`.
