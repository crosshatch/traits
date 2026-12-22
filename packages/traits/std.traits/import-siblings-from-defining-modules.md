---
name: import-siblings-from-defining-modules
path: "**/*.{ts,tsx}"
content: from\s+["']\.(?:/(?:index(?:\.[cm]?[jt]sx?)?)?)?["']
subject: Imports from a module's own directory barrel, such as ./index.ts, in a file in the same directory.
assertion: Import from the sibling file that defines each item, not from the directory's own index barrel. If an item is defined in the barrel itself, move it into its own module and re-export it from the barrel. Code outside the directory may still import through the barrel.
purpose: A barrel re-exports the modules in its directory. When one of those modules imports from that same barrel, it depends on a file that re-exports it.
---

```diff
-import { AllowanceError, AllowanceWindow, type UnpricedPolicy } from "./index.ts"
+import { AllowanceError } from "./AllowanceError.ts"
+import { AllowanceWindow } from "./AllowanceWindow.ts"
+import type { UnpricedPolicy } from "./UnpricedPolicy.ts"
```
