---
name: namespace-reexports-for-multi-export-schema-modules
path: packages/traits/**/*.ts
subject: Shared schema modules that export helpers or other items alongside a schema.
assertion: Re-export these modules as namespaces from schema/index.ts and access their members through the namespace. A schema and its same-named type alone may stay flat.
purpose: Keep related items grouped and avoid inventing prefixed aliases for helpers.
---

```diff
-export { Digest, fromJson as digestFromJson } from "./Digest.ts"
+export * as Digest from "./Digest.ts"
```
