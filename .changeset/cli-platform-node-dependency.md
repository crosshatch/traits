---
"traits": patch
---

`@effect/platform-node` is a regular dependency instead of an optional peer, so
the `traits` command starts when run through `npx`, `pnpm dlx`, or a global
install, where optional peers are not installed.
