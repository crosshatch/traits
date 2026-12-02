---
"traits": patch
---

`traits scope` now asks the agent a second time, for `signals`, about the traits
it proposes no anchors for: lowercase words or stems that the path or text of
code about each trait contains. Signals that no project file contains are turned
away. Proposed `match` patterns are now also checked against the files that
contain the trait's anchors or signals, and turned away when they leave out more
than two in five of them, since those files are where the trait applies.
