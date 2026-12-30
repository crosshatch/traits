---
"traits": patch
---

Traits reports anonymous traces of its own work: the steps of a run, how long
they took, the kind of error they ended with and where in Traits' code it came
from, never what it said, the model used and its token counts, a random
installation identifier, which cloud sandbox it ran in when it recognizes one, a
SHA-256 digest of the address of the Git `origin` remote, never the address, how
many processors and how much memory the machine has, and the Traits, Node.js and
operating system versions. Nothing of the project's contents is reported. Turn
it off with `traits telemetry disable` or `DO_NOT_TRACK=1`. The
`traits telemetry` commands work outside a Git repository. See
`docs/telemetry.md`.
