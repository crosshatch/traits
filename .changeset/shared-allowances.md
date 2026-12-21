---
"traits": minor
---

Replace the per-run dollar budget with a rolling seven-day USD allowance for
provider-reported decision model costs. The CLI and MCP share the limit and
usage across worktrees in the main checkout's `traits.sqlite`. Set the limit
with `traits evaluate --allowance 2.50` or `traits allowance set --usd 2.50`.
Inspect it with `traits allowance status`. Interactive runs can raise the saved
limit when checks run out of funds. In-flight requests may exceed the limit.

Replace `--budget` with `--allowance` and handle `AllowanceExhausted` in place
of `BudgetExhausted`. The GitHub Action now takes an `allowance` in USD per run.
Agent costs are separate.

Missing prices block further requests under a finite limit by default. Use
`traits allowance set --unpriced warn` or the MCP policy prompt to count only
known costs. Actual charges can then exceed the limit. The GitHub Action also
accepts `unpriced`. Existing stores need the policy column described in
`docs/SETUP.md`. Only verbose summaries show token counts.
