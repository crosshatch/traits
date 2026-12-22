---
name: derive-stack-name-from-package-json
path: "**/alchemy.run.ts"
subject:
  The name passed to `Alchemy.Stack` in a package whose stack is named after the
  package.
assertion:
  'The stack name is not a string literal repeating the `name` field of the
  package''s own package.json. The file imports that package.json (for example
  `import PackageJson from "./package.json" with { type: "json" }`) and passes
  `PackageJson.name`.'
purpose:
  Keep package.json as the single source of the name, so the stack name cannot
  drift from the package name.
---

```diff
+import PackageJson from "./package.json" with { type: "json" }
+
 export default Alchemy.Stack(
-  "telemetry.traits.sh",
+  PackageJson.name,
   { ... },
   ...
 )
```
