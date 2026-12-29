---
"traits": patch
---

Detect contradicting traits before `check` assesses files. Contradicting pairs
are listed in `report.contradictions` and in CLI output, and neither trait of a
pair is checked, giving each file a `Contradicting` outcome, until the
contradiction is resolved.
