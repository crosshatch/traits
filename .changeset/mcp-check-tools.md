---
"traits": patch
---

The MCP server checks through three tools. `check` checks files against traits
and returns a report of suspicions, incomplete checks, uncertain findings and
contradicting traits, with the guidance of each trait a suspicion violates. It
takes `files` and `traits` to narrow one check, and `verbose` to include every
assessed segment. Each suspicion carries an `id` and a `dismissible` flag under
`metadata`. A reply carries `next`, with one short step for each of suspicions,
contradictions and incomplete checks that the report holds, and a `warning` when
the check was narrowed and so covers only part of the project.

`dismiss` marks verified false positives from the latest check as passing, given
each finding's `id` and evidence. It returns the accepted IDs and the `rejected`
ones, each with a reason: `Stale`, `Duplicate`, `NotDismissible` or
`Unreadable`. A dismissal holds until the file or the trait's criteria change.

`inspect` reads the last successful check of the session again without reading
files or asking the model. It filters by path, trait and location, and shows
what a narrowed check was narrowed to.

`dismiss` and `reflect` warn when files or traits changed since the latest
check, naming them.
