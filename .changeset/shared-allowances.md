---
"traits": minor
---

Replace the per-run dollar budget with a rolling seven-day USD allowance for
provider-reported decision model costs. The CLI and MCP share the limit and
usage across worktrees in the main checkout's `traits.sqlite`. Set the limit
with `traits check --allowance 2.50` or `traits allowance set --usd 2.50`.
Inspect it with `traits allowance status`. Interactive CLI runs can raise the
saved limit when checks run out of funds, and an agent sets it with the
`setAllowance` MCP tool after asking you. In-flight requests may exceed the
limit.

Replace `--budget` with `--allowance` and handle `AllowanceExhausted` in place
of `BudgetExhausted`. The GitHub Action now takes an `allowance` in USD per run.
Agent costs are separate.

The `openai` and `cloudflare` providers report no prices, so a limit above zero
cannot cap them: Traits refuses to spend under one and asks for
`traits allowance set --usd -1` or an `openrouter` model. Only verbose summaries
show token counts.
