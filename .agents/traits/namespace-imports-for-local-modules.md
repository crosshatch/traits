---
name: namespace-imports-for-local-modules
subject: Imports of more than two exports from a local project module, or
  multiple local exports aliased with a shared module-name prefix, in
  TypeScript, TSX, JavaScript, or JSX.
assertion: For local project modules, prefer namespace imports and qualified
  member access when importing more than two exports or when multiple exports
  would otherwise have aliases sharing a module-name prefix. For example, use
  import * as Trait from "./Trait.ts" with Trait.parse, Trait.serialize,
  Trait.Trait, and Trait.TraitName.
purpose: Make related local exports visibly belong to their module without
  repetitive aliases or crowded named imports.
---
```diff
-import { parse, serialize, Trait } from "./Trait.ts"
+import * as Trait from "./Trait.ts"
```
