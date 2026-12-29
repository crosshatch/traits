---
name: provider-specifics-stay-in-provider-layers
path: packages/traits/**/*.ts
content:
  - "[Oo]pen[Rr]outer|[Oo]pen[Aa][Ii]|[Cc]loudflare"
  - \bmetadata\b
  - \busage\b
subject: TypeScript code outside the provider-specific layer constructors (the per-provider `layers` records and Provider/ modules) that consumes model responses, usage or metadata.
assertion: The code does not read provider-keyed fields such as `metadata.openrouter`, branch on a provider name or otherwise depend on one provider's response shape. The provider's own layer extracts such values and hands on neutral ones, such as a reported cost. Tests may build provider-shaped fixtures.
purpose: Accounting and decision logic treat every model provider alike, and adding or swapping a provider only touches the layer that builds it.
---

```diff
-const cost = yield* Money.reportedCost(metadata.openrouter?.cost)
+const cost = yield* Money.reportedCost(metadata.cost)
```
