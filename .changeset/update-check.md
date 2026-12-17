---
"traits": patch
---

`evaluate` asks npm for the latest release of Traits before it checks anything.
When that is later than the version running, it exits with 3 and says which
version to update to, so that an agent updates the package first. Nothing is
reported when npm does not answer within 3 seconds.
