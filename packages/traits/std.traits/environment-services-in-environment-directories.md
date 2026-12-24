---
name: environment-services-in-environment-directories
path: "**/*.{ts,tsx,mts,cts}"
subject: Modules that directly open a concrete environment resource, such as a SQLite file at a path, a dotenv file, or a driver or platform package such as @effect/sql-sqlite-node, @effect/platform-node or a Cloudflare runtime module. Exclude tests, test fixtures, Node built-ins that open no resource, such as node:util or node:os, and modules that use only Effect's abstract services, such as FileSystem, Path, ChildProcessSpawner or Config.
assertion: The module lives in its environment's directory with that environment's prefix, such as `Local/LocalDatabase.ts`, or in the platform's own package when it needs that platform's dependencies. Entrypoints and programs that run in only one environment may provide its platform layers inline. Propose moving an existing module instead of moving it.
purpose: A new environment, such as a hosted store, adds a sibling directory or package without editing domain modules.
---
