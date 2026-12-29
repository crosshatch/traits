---
"traits": patch
---

Installing Traits no longer brings in `drizzle-kit` or `esbuild`. pnpm stops an
install when a dependency such as `esbuild` has a build script nobody has
approved, so adding Traits to a pnpm project could fail.
