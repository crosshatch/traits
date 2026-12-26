---
name: export-member-key-unions-from-their-module
path: "**/*.{ts,tsx,mts,cts}"
content: \[\s*"[^"]+"\s*\|\s*"
subject: Indexed access types in a consumer that select several members of another module or object by an inline union of their names, such as `(typeof ProviderClient)["openrouterCompatible" | "cloudflareCompatible"]`.
assertion: The union of member names is declared as a named, exported type in the module that defines those members, and the consumer references it by that name, such as `(typeof ProviderClient)[ProviderClient.CompatibleClientName]`.
purpose: The module that owns the members also owns which of them belong together, so adding, renaming or removing one updates the grouping in one place instead of in every consumer that repeats the names.
---

```diff
 // Provider/ProviderClient.ts
+export type CompatibleClientName = "openrouterCompatible" | "cloudflareCompatible"

 // Embedding/EmbeddingModel.ts
-  client: (typeof ProviderClient)["openrouterCompatible" | "cloudflareCompatible"],
+  client: (typeof ProviderClient)[ProviderClient.CompatibleClientName],
```
