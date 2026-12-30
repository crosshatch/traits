---
name: shared-struct-fields-in-common-fields-module
path: packages/traits/**/*.ts
subject: A schema field definition that two or more structs in one directory share.
assertion: This is the project's convention for where a single shared field's definition lives and how it is named, which hold-associated-and-shared-data-as-named-fields leaves to the project. When the structs are in two or more modules, the field is exported under its own key name from a module named CommonFields.ts in that directory. Structs import it by that name and use the shorthand property. It does not get a module of its own or a PascalCase schema-style name. When only one module uses the field, it is an unexported constant in that module, and a CommonFields.ts left with no other field is deleted.
purpose: A reader looking for a field shared across modules finds it in one known module instead of searching the directory, and editing it there changes every struct that uses it, so their definitions cannot drift apart. A field with one consuming module reads in place, without a second file to open.
---

```diff
-// AgentTimeout.ts
-export const AgentTimeout = /* … */
+// CommonFields.ts
+export const timeout = /* … */

-import { AgentTimeout } from "./AgentTimeout.ts"
+import { timeout } from "./CommonFields.ts"
 export const PresetAgent = S.Struct({
-  timeout: AgentTimeout
+  timeout
 })
```

One consuming module:

```diff
-// CommonFields.ts
-export const directory = /* … */

 // Evolution.ts
-import { directory } from "./CommonFields.ts"
+const directory = /* … */
 export const TraitDraft = S.Struct({ directory, trait: Trait })
 export const TraitReplacement = S.Struct({ directory: directory.pipe(S.optionalKey), trait: Trait })
```
