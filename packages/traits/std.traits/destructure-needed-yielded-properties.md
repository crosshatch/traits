---
name: destructure-needed-yielded-properties
path: "**/*.{ts,tsx,mts,cts}"
content: = yield\*
subject: Local bindings of object results yielded from Effects or context services. Excludes test files.
assertion: When only data properties of a yielded object are read, destructure them from the yielded result instead of binding the object. Keep the object bound when it is used as a whole, when its methods are called (agent.run(...), fs.readFileString(...)), or when the same effect is yielded more than once in a scope and each result needs its own name, such as before and after snapshots. If a property name collides with another binding such as a parameter, rename that binding instead of aliasing the property.
purpose: Make dependencies explicit at the binding site without unnecessary intermediate names.
---

```diff
-const paths = yield* WorkspacePaths
-const lockPath = paths.lock
+const { lock } = yield* WorkspacePaths
```
