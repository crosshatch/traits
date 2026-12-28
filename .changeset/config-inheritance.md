---
"traits": minor
---

Traits in places Git does not list for the project, such as submodules and
packages in `node_modules`, are checked against only once enabled.
`traits inheritance review` and the `inherit` MCP tool go through them one at a
time, showing what each duplicates and what it would flag, and save each ruling
under `inheritance` in `traits.json` with a digest of the definition. A trait
whose definition changes is left out until it is reviewed again, and
`traits check --frozen` fails while any awaits review. An approved proposal that
saves a trait in a submodule enables it as it is saved. A trait with a prelude
is checked against only after it is enabled. A ruling on a trait that is gone
from a place still there, or on a file that is now the project's own, is
reported by a check and dropped from `traits.json` by the next review.
`traits inheritance enable` and `traits inheritance disable`, and `inherit` with
a ruling that names no digest, change the ruling on one trait. Rulings are saved
grouped by directory, each file named without its `.md` and given `y` or `n`
then the digest, and `inheritance` is written last in `traits.json`. The GitHub
Action runs the check with `--frozen` unless its `frozen` input is `false`.
