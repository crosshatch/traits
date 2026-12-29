---
"traits": patch
---

Telemetry also reports a SHA-256 digest of the address of the Git `origin`
remote, never the address, and how many processors and how much memory the
machine has, so that installations can be told apart from automated sandboxes.
Database statements, JSON encoding and digest steps are no longer reported. See
`docs/telemetry.md`.
