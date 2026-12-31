---
"traits": patch
---

Traits in places Git does not list for the project, such as submodules and
packages in `node_modules`, are checked against only once enabled. The `acquire`
MCP tool goes through them one at a time, showing what each duplicates and what
it would flag, and saves each ruling in `traits-lock.json`, beside
`traits.json`, with a digest of the definition. Rulings are saved grouped by
directory, each file named without its `.md` and given `y` or `n` then the
digest. `traits acquired status` lists them, and `traits acquired enable` and
`traits acquired disable`, or `acquire` with a ruling that names no digest,
change the ruling on one trait.

A trait whose definition changes is left out until it is reviewed again, and
`traits check --frozen` fails while any awaits review. The GitHub Action runs
the check with `--frozen` unless its `frozen` input is `false`. A ruling on a
trait that is gone from a place still there, or on a file that is now the
project's own, is reported by a check and dropped from `traits-lock.json` by the
next review.

An approved proposal that saves a trait in a submodule enables it as it is
saved, and the agent tells you that the change still has to be committed and
pushed there, and the submodule staged in your project.
