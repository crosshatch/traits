---
name: reserve-scope-for-effect-scopes
path: "**/*.{ts,tsx,mts,cts}"
content: Scope
subject: Names of types, services, schemas, modules, variables and functions that contain the word Scope, in code that uses Effect.
assertion: The name refers to an Effect Scope or to something that opens, closes or runs within one, such as Scope.Scope, forkScoped or makeTempDirectoryScoped. A concept that is not a resource lifetime, such as the range of files or items an operation covers, is named with another noun, such as Selection, Range or Extent.
purpose: In an Effect codebase Scope already means a resource lifetime, so a domain concept with Scope in its name is read as one and misleads readers about what the value holds.
---

A service that narrows which files and traits one check covers is not a resource lifetime:

```diff
-export class CheckScope extends Context.Reference<{ readonly files?: ReadonlyArray<GlobPattern> }>(
-  "traits/Check/CheckScope",
+export class CheckSelection extends Context.Reference<{ readonly files?: ReadonlyArray<GlobPattern> }>(
+  "traits/Check/CheckSelection",
   { defaultValue: () => ({}) }
 ) {}
```
