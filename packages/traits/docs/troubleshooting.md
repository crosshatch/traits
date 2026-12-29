---
title: Troubleshooting
description: Setup problems Traits reports, and what to do about each.
section: Running Traits
order: 5
---

# Troubleshooting

Before every check, and when the MCP server starts, Traits checks the setup it
can check without spending anything: the configuration, that credentials are
set, the local database, Git's ignore rules, every trait file and the agent.
These checks cannot tell whether the provider accepts the credentials or whether
the agent is signed in.

The server reports problems in its startup instructions, which your agent reads
and can act on. The CLI prints them and exits with code 3. Restart the server
after fixing anything in its environment, such as `.env`, or after repairing the
database.

## Setup problems

| Problem               | What to do                                                                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| No configuration      | Create `traits.json`; see [install](install.md). For a project on an earlier release, follow "Coming from an earlier release" in `SETUP.md`. |
| Invalid configuration | Correct `traits.json` against its schema. The message gives the failing setting.                                                             |
| Credentials missing   | Set the provider's variables in the environment or `.env`; see [traits.json](configuration.md#models).                                       |
| Database unusable     | Check the permissions of `traits.sqlite`, then follow "Check the local databases" in `SETUP.md`.                                             |
| Database not ignored  | Add `/traits.sqlite` and `/traits.sqlite-*` to the root `.gitignore`, and untrack the files. This is a warning.                              |
| Invalid trait         | Fix the trait file the message names; see [the trait format](trait-format.md).                                                               |
| No agent configured   | Set `agent` in `traits.json`, for a feature that needs one; see [the agent](configuration.md#agent).                                         |
| Agent not executable  | Install the agent's command, or correct `agent`. Without a feature that needs it, this is a warning.                                         |

Preludes and `traits check --review` need an agent, which never edits files.
Fixing code, sharpening traits and resolving tensions are done by your own agent
through the MCP server.

## Common problems

**The agent has no `check` tool.** Traits is off. If `setAllowance` is listed,
ask your agent for trait checking and give it a weekly amount; see
[turning Traits on and off](mcp.md#turning-traits-on-and-off). If your client
still shows an old list of tools, refresh it or reconnect. If no Traits tools
appear at all, look at the harness's MCP server logs.

**The agent reports that Traits cannot check files.** Read the configuration or
credential problem it reports, fix it, and restart the server.

**The provider rejects requests.** The check stops with exit code 3. Check the
API key, the account's credits and that the model in `traits.json` exists at
that provider.

**Checks are rate limited.** Traits retries a rate-limited request up to five
times, then reports the check incomplete. Run it again later, or lower
`concurrency` in `traits.json`.

**Traits refuses to spend under the limit.** The `openai` and `cloudflare`
providers report no prices, so a dollar limit cannot cap them. Remove the limit
with `npx traits allowance set --usd -1` or use an `openrouter` model; see
[providers that report no prices](allowance.md#providers-that-report-no-prices).

**The weekly cost is incomplete.** A provider left out a price. Check
`spend.unpricedRequests` in `npx traits allowance status`, and see
[providers that report no prices](allowance.md#providers-that-report-no-prices).

**Forms fail or disappear.** Remove `"elicitation": "form"` from `traits.json`
to have the agent ask you directly, as it does by default; see
[questions](mcp.md#questions).

**The first check is expensive.** Every file and trait is new to it. Pull the
GitHub Action's decisions with `traits pull`, or take the codebase as it stands
with `traits baseline`; see [saved decisions](local-database.md).

**CI pays again for what a local check already decided.** Local decisions stay
in your own `traits.sqlite` and are never uploaded, so the action and other
machines ask the model again. See
[why local decisions are not shared](local-database.md#why-local-decisions-are-not-shared).

**A check warns that traits await review.** An acquired trait is new or has
changed since it was enabled or disabled, so it is not checked against. Ask your
agent to review acquired traits, or rule on each with `traits acquired enable`
or `disable`, and commit `traits-lock.json`. See
[sharing traits](sharing.md#when-acquired-traits-change).

**`traits check --frozen` fails before checking.** An acquired trait is pending,
unreadable or removed. `traits acquired status` lists which. Review the pending
ones with your agent. For removed ones, delete their entries from
`traits-lock.json`, or let the agent's review drop them, and commit it. For
unreadable ones, fetch the submodule or install the package they come from, or
remove their entries from `traits-lock.json`.

**A check warns that rulings no longer apply.** `traits-lock.json` holds a
ruling on an acquired trait that is gone, or on a file that is now one of the
project's own. A check never changes `traits-lock.json`. Delete the entries, or
ask your agent to review acquired traits, which drops them, and commit it.

**The GitHub Action fails before checking.** It runs frozen, so the cause is the
same as above. Most often the workflow did not fetch the submodule that holds
the enabled traits; see [acquired traits](github-action.md#acquired-traits).

**A trait you enabled is not being checked against.** Run
`traits acquired status`. A pending trait changed since its ruling and an
unreadable one cannot be found, and neither is checked against until settled.
`traits list traits` shows every trait a check uses.

**A new submodule's or package's traits are not found.** Traits looks only in
places `traits-lock.json` has rulings for. Name the directory once: ask your
agent to acquire the traits in it, or run `traits acquired status <directory>`.

**You moved or renamed a trait.** The model is asked again about every file the
trait applies to, and its dismissals end, because saved decisions are keyed by
the trait file's path along with its subject, assertion, purpose and body.

**The agent's Traits tools fail after an upgrade or a change to `traits.json`.**
The MCP server keeps running the version it started with, which may not read a
newer `traits.json` or database. Restart the server, or the agent session that
owns it.

**Every command fails outside a repository.** Traits works inside a Git
checkout. Only `--help`, `--version` and `traits telemetry` work elsewhere.

## Upgrading

When a later release is out, the MCP server tells your agent, and checks keep
working in the meantime. Ask your agent to upgrade Traits with `SETUP.md`, which
covers migrating configuration, traits and the local database from earlier
releases, or update the package yourself and restart the server.
