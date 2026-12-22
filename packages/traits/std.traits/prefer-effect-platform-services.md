---
name: prefer-effect-platform-services
path: "**/*.{ts,tsx,mts,cts}"
content: from ["'](node:)?(fs|fs/promises|path|sqlite)["']
subject:
  Effect application code accessing the filesystem, paths or SQLite where Effect
  provides an equivalent.
assertion:
  Use Effect’s FileSystem, Path and SQL client services for these operations
  instead of importing the corresponding Node modules directly.
purpose:
  Keep platform operations in the Effect runtime so they use the provided
  services and resource scopes.
---

```diff
-import path from "node:path"
+import { Path } from "effect"

+const path = yield* Path.Path
 const file = path.join(directory, filename)
```
