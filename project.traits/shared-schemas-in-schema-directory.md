---
name: shared-schemas-in-schema-directory
path: packages/traits/**/*.ts
subject: Domain-independent schemas in the traits package, including those with a single consumer.
assertion: Define reusable schemas in packages/traits/schema/ and import them where needed. Keep field-specific documentation at the use site. Keep domain-specific schemas, such as TraitName or the decision model in TraitsConfig, in their domain modules even when other domains import them.
purpose: Make shared schemas discoverable without coupling them to a particular use.
---

```diff
-const Directory = S.Union([WorkspacePath, S.Literal(".")]).annotateKey(annotations)
+const Directory = WorkspaceDirectory.annotateKey(annotations)
```
