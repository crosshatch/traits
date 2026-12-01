---
"traits": patch
---

Add `anchors` to traits: text that what a trait applies to always contains, such
as an identifier, an import path, a decorator, or a class name, as one string or
a list of up to 50. A segment that contains none of a trait's anchors is not
checked against the trait, so its subject is never asked about it; a trait with
a prelude looks for its anchors in the whole file. Anchors are plain text, not
patterns, and letter case counts. They work with `match`: a file must match, and
then a segment must contain an anchor. Answers stay remembered as before, and
`--dry` counts only what anchors let through.
