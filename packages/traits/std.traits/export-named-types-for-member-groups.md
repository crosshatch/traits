---
name: export-named-types-for-member-groups
path: "**/*.{ts,tsx,mts,cts}"
content: \(typeof \w+\)\[
subject: Type annotations in a consumer that refer to the type of one or more members of another module by indexing its typeof with member names.
assertion: The module that defines those members exports a named type for what they are, and the consumer references that type instead.
purpose: The module that owns the members also owns what they have in common, so a named type says what the value is in one place, and adding, renaming or removing a member does not change consumers that index by name.
---

```diff
 // Provider/ProviderClient.ts
-export type CompatibleClientName = "openrouterCompatible" | "cloudflareCompatible"
+export type CompatibleClient = Effect.Effect<Layer.Layer<…>, CredentialsError>

 // Embedding/EmbeddingModel.ts
-  client: (typeof ProviderClient)[ProviderClient.CompatibleClientName],
+  client: ProviderClient.CompatibleClient,
```
