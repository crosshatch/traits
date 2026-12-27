---
name: provider-specifics-stay-in-provider-layers
path: packages/traits/**/*.ts
content: \b(openrouter|openai|cloudflare)\b
subject: TypeScript code outside the provider-specific layer constructors (the per-provider `layers` records and Provider/ modules) that consumes model responses, usage or metadata
assertion: The code does not reach into provider-keyed fields (such as `metadata.openrouter`), branch on a provider name, or otherwise depend on one provider's response shape; any such extraction happens in the provider's own layer, which hands neutral values (such as a reported cost) to the rest of the code.
purpose: Keep details of one model provider (OpenRouter, OpenAI, Cloudflare) out of provider-neutral code, so accounting and decision logic treat every provider alike and adding or swapping a provider only touches the layer that builds it.
---

```diff
- const cost = yield* Money.reportedCost(metadata.openrouter?.cost)
+ const cost = yield* Money.reportedCost(response.cost)
```
where the OpenRouter entry in `Decision/DecisionModel.ts` maps `metadata.openrouter.cost` to the neutral field. Tests may build provider-shaped fixtures.
