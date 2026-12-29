---
title: Cost
description: What checks cost, and how to limit it.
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

## Limiting what Traits spends

Traits does not cap spending. Set a limit with your model provider, such as a
credit limit on the API key Traits uses. When the provider refuses a request for
lack of credits, the check fails and says so, and what finished before it is
saved.

`traits check` and `traits tensions` end with what the run's own requests cost.
Use `--verbose` for input and output token counts. An agent the run starts is
billed separately, and the summary says `+ unknown agent costs`.

The summary shows the price each provider reports. The OpenRouter integration
reports one. The direct OpenAI and Cloudflare integrations do not, so their
summary shows `cost unavailable`, and `--verbose` shows the token counts. A
reported zero is free. If a provider that reports prices leaves one out, the
total is marked `(partial)`.

## Turning Traits off

To stop an agent from spending in a repository, ask it to turn Traits off. It
calls the [`disable`](mcp-tools.md#enable-and-disable) tool, which hides every
other Traits tool across the repository's worktrees. Ask for trait checking to
turn it back on. The CLI is unaffected.
