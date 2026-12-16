---
"traits": patch
---

Start without reinstalling when pnpm 10 or later reports that the checkout's
dependencies are current, so root lifecycle scripts such as `preinstall` no
longer rerun at each launch. Fresh and outdated checkouts still install first.
