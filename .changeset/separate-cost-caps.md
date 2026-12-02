---
"traits": minor
---

Cap decision and prelude costs separately. `--stop-after-decision-cost` stops
decision requests, and `--stop-after-prelude-cost` stops prelude tasks.
`--stop-after-cost` still caps the two together. When the prelude cap is
reached, traits that need a prelude are not assessed, and the reason names the
cap. Traits without a prelude are still asked. An unpriced task stops only the
caps that cover it. `--dry` shows decision and prelude costs apart: decisions
are priced from `models.decision.price` or LiteLLM's table, and preludes from
`prelude.estimatedCostPerTask`. The run summary shows what each part cost.
