---
"traits": minor
---

Replace the per-run dollar budget with a rolling seven-day allowance for
decision model input and output tokens. The CLI and MCP share the limit and
usage across worktrees in the main checkout's `traits.sqlite`. Set the limit
with `traits evaluate --allowance 2m` or `traits allowance set --tokens 2m`.
Inspect it with `traits allowance status`. Interactive runs can raise the saved
limit when checks run out of tokens. In-flight requests may exceed the limit.

Replace `--budget` with `--allowance` and handle `AllowanceExhausted` in place
of `BudgetExhausted`. The GitHub Action now takes an `allowance` in tokens per
run. Agent costs are separate.
