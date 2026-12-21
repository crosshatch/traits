---
name: namespace-import-without-duplicate-named-imports
path: "**/*.{ts,tsx,js,jsx,mts,cts}"
content: import\s+(?:type\s+)?\*\s+as\s+
subject: Files that use a namespace import for a module API.
assertion: Access that API’s types and values through the namespace. Avoid also importing members by name, including through another path exposing the same API. Unrelated APIs may use named imports.
purpose: Keep references to one API consistently qualified within a file.
---

```diff
 import * as Usd from "../schema/Usd.ts"
-import { type UsdLimit, Unlimited } from "../schema/Usd.ts"

-const isUnlimited = (limit: UsdLimit) => limit === Unlimited
+const isUnlimited = (limit: Usd.UsdLimit) => limit === Usd.Unlimited
```
