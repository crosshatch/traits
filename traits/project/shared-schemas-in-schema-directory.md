---
name: shared-schemas-in-schema-directory
path: packages/traits/**/*.ts
subject: Domain-independent schemas in the traits package, including those with a single consumer.
assertion: Define reusable schemas in packages/traits/schema/ and import them where needed. Keep field-specific documentation at the use site and domain-specific schemas such as TraitName in their domain modules.
purpose: Make shared schemas discoverable without coupling them to a particular use.
---

```diff
-const Directory = S.Union([WorkspacePath, S.Literal(".")]).annotateKey(annotations)
+const Directory = WorkspaceDirectory.annotateKey(annotations)
```
