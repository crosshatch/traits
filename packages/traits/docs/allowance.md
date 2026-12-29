---
title: Cost
description: What checks cost, and the weekly allowance that caps it.
section: Running Traits
order: 4
---

# Cost

Traits spends money in two places: requests to the decision model, which you pay
your model provider for, and the agents Traits starts, which you pay the agent's
provider for.

Decision requests are made by checks, by [reflection](reflect.md) on your
messages, by [tension](tensions.md) comparisons, by
[`proposeTraits`](adopting.md) comparisons, and by reading an agent's dismissals
after a CLI review. A saved decision is never paid for twice, so the first check
of a project costs the most and later ones pay only for what changed.
[`traits baseline`](local-database.md#taking-the-existing-codebase-as-the-baseline)
and [`traits pull`](local-database.md#pulling-decisions-from-the-github-action)
cost nothing.

Decisions made on your machine are saved only there. CI and other machines pay
for the same file and trait again, because only decisions made in CI are shared;
see
[why local decisions are not shared](local-database.md#why-local-decisions-are-not-shared).

Narrow `path` and `content` filters, short trait bodies and a lint rule wherever
one would do keep the cost down. See [writing good traits](writing-traits.md).

## The weekly allowance

The weekly allowance is in US dollars and shared across worktrees. Each
completed decision request counts at the price reported by its provider. Charges
leave the total seven days after they were recorded. The CLI asks for a limit on
the first interactive run. MCP asks when a check needs funding.

```sh
traits check --allowance 2.50      # save a $2.50 weekly limit and check
traits allowance status            # show the limit, usage and balance in USD
traits allowance set --usd 5       # replace the weekly limit with $5
```

Enter a decimal amount with up to nine fractional digits. Use `0` to block new
charges or `-1` to remove the limit. Unlimited usage still incurs charges and is
recorded. The status JSON uses `-1` for both `limit` and `available` when
unlimited. An unattended first run needs an explicit `--allowance`.

For example, two requests costing $0.03 and $0.12 leave $2.35 of a $2.50
allowance, regardless of the models or token counts. The normal summary shows
USD. Use `--verbose` for input and output token counts.

The limit is soft. Concurrent requests can exceed it, and an interrupted request
may still be billed. Agent charges are separate. When funding runs out, checks
that still need a decision are incomplete. The CLI asks for a new total. The MCP
top-up asks how much to add. Declining a prompt pauses paid MCP tools across
worktrees.

## Missing prices

The OpenRouter integration can report a decision price. The direct OpenAI and
Cloudflare integrations currently do not. A reported zero is free. An omitted
price makes the weekly total incomplete.

- `block` (default) stops further requests under a finite limit until all
  missing prices are acknowledged or leave the seven-day window.
- `warn` counts only known costs and warns when prices are missing. **Actual
  spending can exceed the limit.** If the provider never reports a price, a
  positive limit cannot cap its charges. A zero limit still blocks spending.

```sh
traits allowance clear-unpriced
traits allowance set --unpriced warn
traits allowance set --usd 2.50 --unpriced block
traits allowance status
```

Use `clear-unpriced` to accept the risk of unknown charges once across all
worktrees. Usage stays in the report and actual spending may exceed the limit.
Known charges still count. With `block`, the next missing price blocks spending
again. Clearing does not resume a paused allowance or raise the limit.

The policy is shared across worktrees. Changing only the policy preserves the
limit and pause state. Changing only the amount preserves the policy. The
`check` command also accepts `--unpriced`. The status JSON includes `unpriced`,
`blockedByPrice` and `spend.unpricedRequests`. Unlimited mode (`-1`) continues
regardless of missing prices.

When missing prices block spending, asking to resume Traits opens the
missing-price prompt automatically through `setAllowance({})`. To change just
the policy, ask your agent to change the missing-price policy. It calls
`setAllowance` with `configureUnpriced: true` to prompt for your choice. When
missing prices are pending, choose **Clear** to acknowledge only those included
in the prompt. New requests are unaffected. Cancelling or declining that
question leaves all allowance settings unchanged.
