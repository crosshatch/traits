---
"traits": patch
---

`traits pull` downloads the newest decisions that the GitHub Action saved for
the repository. It adds file assessments and trait comparisons to the local
`traits.sqlite`, preserving local decisions and dismissals. It uses the GitHub
CLI and its sign-in. `--cache-key` selects the decisions of an action with a
`cache-key` other than `default`.
