---
name: import-other-directories-through-barrels
path: packages/traits/**/*.{ts,tsx}
content: from\s+["'](?:\.\./)+(?:[\w.-]+/)*?(?:Agent|Allowance|Assessment|Check|Database|DefaultSegmenter|Evolution|Input|Mcp|Preflight|ProjectLock|Report|Review|Tables|Telemetry|Trait|TraitsConfig)/(?!index\.ts["'])[^"']+["']
subject:
  Imports from a file inside another packages/traits directory that has an
  index.ts barrel. Those directories are Agent, Allowance, Assessment, Check,
  Database, DefaultSegmenter, Evolution, Input, Mcp, Preflight, ProjectLock,
  Report, Review, Tables, Telemetry, Trait and TraitsConfig. Imports into any
  other directory are out of scope.
assertion:
  "Import another directory's items through its index.ts barrel, not from the
  file that defines them. If the barrel does not re-export a needed item,
  re-export it there, as a namespace when the module is used as one. Exception:
  a file that the target barrel itself depends on, directly or transitively,
  imports the defining file instead, because going through the barrel would
  create an import cycle. Imports between files in the same directory are out of
  scope; they use the defining file."
purpose:
  High-level directories such as Cli/ and Mcp/ may depend on most others.
  Importing through barrels gives each file one import per directory it uses.
---

```diff
 // Cli/commands/allowance/clearUnpriced.ts
-import { AllowanceStore } from "../../../Allowance/AllowanceStore.ts"
-import { unpricedWarning } from "../../../Allowance/index.ts"
+import { AllowanceStore, unpricedWarning } from "../../../Allowance/index.ts"
```

Exception, since Allowance/index.ts depends on Tables/:

```ts
// Tables/allowances.ts
import { UnpricedPolicy } from "../Allowance/UnpricedPolicy.ts"
```

When a directory gains or loses an index.ts, update the directory list in both
the subject and the content pattern.
