---
"traits": patch
---

Saving a trait no longer fails with `ENOENT` when `.agents/traits` was removed
while the server was running. The directory is recreated before the write.
