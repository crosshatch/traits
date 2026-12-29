---
"traits": minor
---

`disable` in `traits.json` lists globs over trait files that are not applied,
whether the project's own or acquired ones, and `traits list traits` shows them
under their own heading. `exclude` now only removes files from checks: a trait
file it covers still applies, so move such patterns to `disable`.
