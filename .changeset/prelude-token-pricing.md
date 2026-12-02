---
"traits": patch
---

Price prelude tasks from the tokens they use. Name the agent's model under
`prelude.model` in `traits/config.json`, and a task whose agent reports no cost,
such as Codex, is priced at that model's price from LiteLLM's table. The table
is kept in `traits/.cache/prices.json` for 24 hours, fetched again at most once
a minute for a model it does not list, and used as kept when it cannot be
fetched. `prelude.prices` sets a model's price instead. `--stop-after-cost` now
counts these tasks, and the report shows how many costs were reported by the
agent, priced from tokens, or unpriced.
