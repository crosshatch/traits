---
"traits": minor
---

Save each assessment under a digest of the trait's subject, assertion and
purpose, which are all the decision model judges by, in place of a digest of the
trait file. Editing a trait's body, name or filters now keeps its saved
assessments and dismissals.

The `assessments` table renames `traitDigest` to `criteriaDigest`. An existing
`traits.sqlite` is refused until the column is renamed. `docs/SETUP.md` has the
statement. Earlier assessments and dismissals no longer apply, so the first
check asks about every file again. With the GitHub Action, change `cache-key` to
start from a fresh store.
