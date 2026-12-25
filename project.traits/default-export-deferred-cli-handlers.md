---
name: default-export-deferred-cli-handlers
path:
  - packages/traits/Cli/commands/**/handle.ts
  - packages/traits/Cli/Handler.ts
subject: CLI handler modules loaded through Handler.lazy and the Handler.lazy function itself.
assertion: Export the deferred handler as the module’s default export. Have Handler.lazy invoke that default export.
purpose: Keep a consistent entry point for deferred CLI handlers without requiring a specific local function name.
---
