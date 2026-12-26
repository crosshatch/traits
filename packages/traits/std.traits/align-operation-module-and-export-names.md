---
name: align-operation-module-and-export-names
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
subject: Operation-focused modules and their primary exports.
assertion: For operation-focused modules, keep the filename and primary export aligned with the operation's canonical name. When improving that name, rename the file and export together and update consumers to import it directly, rather than retaining the old source name behind an import alias.
purpose: Make operations easy to locate and recognize without tracing aliases across modules.
---

```diff
-import { evaluate as check } from "./evaluate.ts"
+import { check } from "./check.ts"
```

Not a deviation: a module named for a thing or an activity and consumed through a namespace import, whose export is the verb on it, such as AtomicFile.ts exporting `write` (`AtomicFile.write`). The module name and the export read together as the operation's name.

Deviation: a module imported by name whose one export is unrelated to the file's name, such as Limits.ts exporting only `clampRate`; name the file clampRate.ts.
