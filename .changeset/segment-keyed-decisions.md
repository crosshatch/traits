---
"traits": minor
---

Save decisions by segment instead of by file, so an edit asks the decision model
only about the segments whose text changed. Each request shares one segment's
path and text across the applicable trait questions. Other segments and line
numbers are no longer part of the model input.

- A decision is kept for a file's path, a segment's text and a trait's criteria,
  wherever in the file the segment sits. Editing one function no longer asks
  again about the rest of the file. Renaming or moving a file still asks again
  about all of it.
- `traits baseline` passes each segment. After an edit to a baselined file, a
  check asks about, and reports, only the segments that changed.
- Dismissals and baseline passes no longer depend on the decision model, so
  changing `models.decision` keeps them. A dismissal still applies only while
  the segment is a suspicion.
- A dismissal survives edits elsewhere in its file.
- `traits prune` counts decisions and passes, and deletes those of segments that
  no checked file holds now.

Upgrading clears the decisions, dismissals and baseline saved by earlier
versions, because they were not kept by segment. The first check afterwards asks
the decision model about every file again. Run `traits baseline` first to avoid
that in a codebase you trust.
