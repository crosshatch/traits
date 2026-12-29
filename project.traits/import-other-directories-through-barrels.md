---
name: import-other-directories-through-barrels
path: packages/traits/**/*.{ts,tsx}
content: from\s+["'](?:\.\./)+(?:[\w.-]+/)*?(?:Agent|Allowance|Assessment|Check|Database|DefaultSegmenter|Evolution|Input|Mcp|Preflight|ProjectLock|Report|Review|Tables|Telemetry|Trait|TraitsConfig|TraitsLock)/(?!index\.ts["'])[^"']+["']
subject: "Imports from a file inside another packages/traits directory that has an index.ts barrel: Agent, Allowance, Assessment, Check, Database, DefaultSegmenter, Evolution, Input, Mcp, Preflight, ProjectLock, Report, Review, Tables, Telemetry, Trait, TraitsConfig and TraitsLock."
assertion: "Import another directory's items through its index.ts barrel, not from the file that defines them. If the barrel does not re-export a needed item, re-export it there, as a namespace when the module is used as one. Exception: a file that the target barrel itself depends on, directly or transitively, imports the defining file, because going through the barrel would create an import cycle."
purpose: A directory's barrel is its public surface, so moving or renaming a module inside it changes no importer, and a reader sees each file's dependencies on other directories in one import apiece.
---

```diff
 // Cli/commands/allowance/clearUnpriced.ts
-import { AllowanceStore } from "../../../Allowance/AllowanceStore.ts"
-import { unpricedWarning } from "../../../Allowance/index.ts"
+import { AllowanceStore, unpricedWarning } from "../../../Allowance/index.ts"
```

Exception example: Tables/allowances.ts imports `../Allowance/UnpricedPolicy.ts`, since Allowance/index.ts depends on Tables/.

When a directory gains or loses an index.ts, update the directory list in both the subject and the content pattern.
