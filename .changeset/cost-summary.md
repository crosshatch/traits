---
"traits": patch
---

`traits check` and `traits tensions` end with what the run's own requests cost,
as far as the provider reports it: `openrouter` reports a price, while `openai`
and `cloudflare` report only token counts, which `--verbose` shows. Traits does
not cap what the decision model spends, so set a spending limit with your model
provider.
