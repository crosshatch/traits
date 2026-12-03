---
"traits": minor
---

Add `traits migrate`, a deterministic, rerunnable rewrite of trait files from
the `requirement`/`applicability` format to `subject`/`assertion` that writes
atomically and skips, with a reason, any file it cannot map faithfully. Add
`traits sync-skill` to replace stale installed skill copies with the packaged
skill. The parse-error recovery instructions and the README and SETUP guides now
point to both, and document that the first start after an upgrade installs
dependencies and can exceed an agent's startup timeout.
