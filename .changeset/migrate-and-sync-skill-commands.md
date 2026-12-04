---
"traits": minor
---

Add `traits sync-skill` to replace stale installed skill copies with the
packaged skill. The parse-error recovery instructions direct the agent to
migrate older trait files itself, inferring the mapping from each file's content
and the installed format, and the README and SETUP guides describe this flow and
document that the first start after an upgrade installs dependencies and can
exceed an agent's startup timeout.
