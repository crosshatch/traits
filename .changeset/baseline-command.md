---
"traits": patch
---

`traits baseline` takes the codebase as it stands as the baseline: every file
passes every trait without asking the decision model, for starting to use Traits
in a codebase you trust. A baseline pass holds until the file, the trait's
criteria or the decision model changes, and the usual check then applies.
Baseline passes appear as exclusions by `baseline` in `inspect`. The GitHub
Action's `baseline` input does the same for the decisions it saves, and
`traits pull` brings that baseline to the local database.
