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
that still need a decision are incomplete. The CLI asks for a new total. Over
MCP the check says so, and you can give your agent a higher weekly amount. A
limit of `0` turns the MCP tools off across worktrees.

## Providers that report no prices

The allowance counts what each request cost, as its provider reports it. The
OpenRouter integration reports a price. The direct OpenAI and Cloudflare
integrations do not, so a dollar limit cannot cap what they spend.

With an `openai` or `cloudflare` decision model, the CLI's first-run prompt asks
only whether to run without a limit. Traits refuses to make a request under a
limit above zero and says why. Either remove the limit or use an `openrouter`
model:

```sh
traits allowance set --usd -1    # run without a limit
```

Without a limit, usage is still recorded: the summary shows `cost unavailable`,
and `--verbose` shows the token counts. A limit of `0` still blocks spending.

A reported zero is free. If a provider that reports prices leaves one out, that
request counts as nothing toward the limit, the total is marked `(partial)`, and
Traits warns that actual charges may exceed the limit until the request leaves
the seven-day window. `spend.unpricedRequests` in `traits allowance status`
counts such requests.
