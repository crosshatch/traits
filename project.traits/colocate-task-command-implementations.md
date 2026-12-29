---
name: colocate-task-command-implementations
path: tasks/**
subject: The task CLI's command modules and their imports of modules outside the task CLI's source directory.
assertion: Each task CLI command's entry point and the modules that only the task CLI uses are together within the task CLI's source directory. A module imported from elsewhere in the repository is one that code outside the task CLI also uses, and it may remain in its shared location.
purpose: Keep command ownership clear and make task implementations easy to discover without duplicating shared functionality.
---

```diff
 // tasks/codegen.ts
-import { writeSchemas } from "../packages/traits/util/writeSchemas.ts"
+import { writeSchemas } from "./writeSchemas.ts"
 import config from "../vite.config.ts"
```
