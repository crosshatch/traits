# Trait integrity

What must be true of a set of traits for their lineage, revisions and names to
stay trustworthy across a Git history, and how to validate it before a change
merges.

## Model

A change proposes a set of traits (the **proposal**). It will be merged into a
branch that already holds traits (the **baseline**, the merge target). The
conditions below are judged on the proposal against the baseline, as the
baseline will be once the change has merged.

History is carried by the trait files themselves:

| Field      | On                        | Meaning                                                                           |
| ---------- | ------------------------- | --------------------------------------------------------------------------------- |
| `name`     | every trait               | Its identity.                                                                     |
| `lineage`  | a trait, optional         | `{ from, because }`: the traits it descends from (one or more, by name), and why. |
| `revision` | a trait, optional         | Why the trait was _last_ revised. Replaced on each revision.                      |
| `retired`  | a retired trait, required | Why the trait is no longer in force.                                              |

A **retired trait** is a trait as it last stood, plus the reason it was retired.
It stays on disk so its history remains readable, and **its name stays
reserved**.

Earlier `revision` reasons are not kept in the file; Git history keeps them. A
missing or stale reason therefore cannot be repaired after the merge.

## Terms

- **Active**: a trait in force.
- **Retired**: a trait no longer in force.
- **Proposed names**: the names of all active and retired traits in the
  proposal.
- **Known names**: every name the baseline has ever held, active or retired.
- **Lasting name**: a name that is proposed or known. It will exist once the
  change merges.

Every problem found should be reported with the path of the file it concerns,
and all problems should be gathered in one pass, not just the first.

## Conditions

### 1. Every entry is well formed and named for its trait

- Each trait file decodes against the trait schema, with no unknown fields.
- The file's name matches the trait's `name`.
- A retired trait has a `retired` reason.

Name is the identity every other condition keys on. If it can't be trusted,
lineage and reservation would point at the wrong trait.

### 2. A retired name stays reserved

**No name is both active and retired.**

Retiring is a tombstone, not a delete. A reference to a name made earlier must
never later resolve to unrelated content.

_Validate:_ intersect the active names with the retired names. Any overlap is a
violation.

_Fix:_ give the new trait a new name. If it truly continues the retired one,
give it a `lineage` from it. Lineage may point at retired traits.

### 3. Lineage points only at traits that will exist

**Every name in `lineage.from` is a lasting name.** This holds for retired
traits too, since their lineage is still history.

A dangling edge appears when a trait is added and then removed or renamed inside
one change. Only the net result reaches the baseline, so the intermediate trait
never exists, yet traits written in between may descend from it.

_Validate:_

1. Collect every `from` name that is not a proposed name.
2. Each of those must be a known name. If it is, it's fine.
3. For any that is neither, decide which of two cases it is:
   - **Never a trait.** The baseline has no record of it. It is a typo or an
     invention. Remove it or correct it.
   - **Added and removed within this change.** Follow its own lineage back
     through names that won't last, collecting the first lasting name on each
     path. Stop at a lasting name and don't go past it. Track visited names, so
     a cycle can't loop. A name with no lineage ends its path.
     - If that finds lasting ancestors, descend from those instead (list them in
       a stable, sorted order).
     - If it finds none, the trait descended from nothing that will exist, so
       leave that `from` out.

The second case's guidance is what makes the failure actionable: it names what
the author should have pointed at.

### 4. A revised trait says why

**Every active trait that differs from its baseline version carries a reason for
the difference.**

- Only traits that exist in the baseline are compared. A trait new to the change
  has no earlier version, so it is not a revision (its lineage is still held to
  condition 3).
- "Differs" means unequal in any field, including `lineage`, `revision` and
  `body`.
- A difference is **explained** if either holds:
  - **The lineage is new.** The trait has a `lineage` and the baseline version
    either had none, or had a different `because`, or a different `from`
    (compared by element and order).
  - **The revision is new.** The trait has a `revision` and it is not equal to
    the baseline version's.

_Consequences:_

- The reason must change. Editing a trait but leaving the old `revision` text in
  place is a violation, because `revision` is the reason for the _last_ revision
  and must be rewritten each time.
- Changing only `lineage` is a sufficient explanation (a rename or split need
  not also set `revision`).
- Removing `revision` or `lineage` is itself a change, and doesn't explain
  itself.
- Reordering `lineage.from` counts as a new lineage.
- Changing only `body` still needs a new `revision`.

_Fix:_ write a new `revision` saying why the trait changed.

## Conditions that follow from Git

- **Judge against the merge target,** not the point where the branch started. If
  the target moved on (a rebase, a concurrent merge), the baseline version of a
  trait may differ from what the author saw, and condition 4 must be evaluated
  again against what is really there.
- **Judge the merged result** where possible: the merge commit, or the branch
  after rebasing. Every condition assumes the proposal is what the baseline will
  become.
- **Judge the net change, not each commit.** A trait added and dropped within a
  branch leaves nothing in the baseline, but may leave behind lineage that
  points at it. That is what condition 3 catches.
- **Concurrent edits to a trait:** if two branches revise the same trait to
  identical text, the second to merge has no difference and needs nothing. If
  they differ, the second author must say why again against the new baseline.
- **Digests are not integrity.** A lineage or revision edit changes a trait's
  digest like any other field, so journal records that referenced the old digest
  stop matching. That mismatch is informational and never blocks a merge. The
  conditions here are what block.

## Checklist before merging

- [ ] Every trait file decodes, and matches its name.
- [ ] Every retired trait has a `retired` reason.
- [ ] No active trait shares a name with a retired trait.
- [ ] Every `lineage.from` names an active, retired, or baseline-known trait.
- [ ] No lineage points at a trait this same change added and removed.
- [ ] Every trait that differs from the baseline has a new `revision` or a new
      `lineage`.

## Further conditions to decide on

These are not yet settled. Each is a way history could break that the conditions
above don't speak to.

1. **No silent deletion.** A trait active in the baseline should not be absent
   from the proposal. It should be retired, otherwise its name is freed.
2. **Reservation against the baseline.** A name the baseline retired should not
   come back as an active trait, even if the change deletes the retired file.
   The known names are enough to check this.
3. **Retired traits are frozen.** Once retired, a trait should not change, apart
   from the change that retired it.
4. **Retiring is a revision.** Moving an active trait to retired should be
   explained by its `retired` reason, and that reason should be new.
5. **No lineage cycles or self-descent.** `from` should not name the trait
   itself, and traits should not descend from each other.
6. **Lineage is a name, not a version.** `from` says "as they stood when it
   did", but names no digest, so it can't be checked that an ancestor wasn't
   edited afterwards.
7. **Reason quality.** A reason need only differ; whether it is meaningful is up
   to review.
