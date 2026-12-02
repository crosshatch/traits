---
"traits": patch
---

Add `traits scope`, which proposes `match` patterns and `anchors` for traits that
lack them. It asks the agent named under `prelude` in `traits/config.json`, run
read-only from the workspace root, about a few traits at a time, showing it how
the project's files are laid out. It prints what it proposes for review, and
`--write` writes it into the workspace's own trait files, filling only the
fields a trait lacks. Patterns that match no project file, and anchors that no
file they let through contains, are turned away, since they would keep a trait
from ever being checked.
