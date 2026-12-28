---
"traits": minor
---

Save each assessment under the trait's criteria alone, without the trait's path.
Moving or renaming a trait, or taking the same trait from another place such as
a submodule, now keeps its saved assessments and dismissals.

The `assessments` table drops `traitPath`. An existing `traits.sqlite` is
refused until the column is dropped. `SETUP.md` has the statements.
`traits prune` no longer counts assessments of traits that are gone apart from
those of earlier criteria.

`traits inheritance review` no longer stops at a trait whose suspicions remain.
It goes through every trait, names the enabled ones that suspicions remain
against when it ends, and exits with `1`.
