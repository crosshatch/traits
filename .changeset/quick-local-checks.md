---
"traits": patch
---

Speed up CLI startup and cached checks. The published CLI now loads command
handlers and provider clients on demand. Checks reuse the database and model
configuration validated during setup and skip tokenization and TypeScript
parsing for fully cached files.
