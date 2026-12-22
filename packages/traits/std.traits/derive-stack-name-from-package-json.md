---
name: derive-stack-name-from-package-json
path: "**/alchemy.run.ts"
subject: An `Alchemy.Stack` name written as a string literal equal to the `name` in the package's own package.json.
assertion: Import the package.json and pass `PackageJson.name`.
purpose: Keep the stack name from drifting from the package name.
---

```diff
+import PackageJson from "./package.json" with { type: "json" }
+
-export default Alchemy.Stack("my-app", options, program)
+export default Alchemy.Stack(PackageJson.name, options, program)
```
