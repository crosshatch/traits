---
name: environment-services-in-environment-directories
path: "**/*.{ts,tsx,mts,cts}"
subject: "Non-test modules that open a concrete environment resource directly, such as a SQLite file at a path, a dotenv file, or a driver or platform package like @effect/sql-sqlite-node, @effect/platform-node or a Cloudflare runtime module. Out of scope: tests and test fixtures, Node built-in helpers that open no resource (such as node:util or node:os), and modules that use only Effect's abstract services such as FileSystem, Path, ChildProcessSpawner or Config."
assertion: Such a module lives in its environment's directory, with that environment's prefix, such as `Local/LocalDatabase.ts` for a local SQLite file, or in the platform's own package when it needs that platform's dependencies. Domain directories don't depend on environment drivers or open environment resources themselves. Entrypoints and programs that run in only one environment may provide its platform layers inline. To move an existing module, propose the move instead of doing it.
purpose: Code that touches a specific environment stays in one place, so a new environment, such as a hosted store, adds a sibling directory or package rather than editing domain modules.
---
