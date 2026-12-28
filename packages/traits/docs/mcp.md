---
title: Traits in your agent
description: How the MCP server works with your agent, session by session.
section: Running Traits
order: 1
---

# Traits in your agent

Traits reaches your agent as an MCP server, which its harness starts with
`traits mcp`; [install](install.md) shows how for each harness. When it starts,
the server tells the agent how to use its tools:

1. Call [`reflect`](reflect.md) on every message, before answering.
2. Draft what is worth keeping and [propose it](adopting.md) for your approval.
3. Call [`check`](how-checks-work.md) after changing the project, and
   [fix or dismiss](fixing.md) what it finds before reporting the work done.

Clients decide when to call tools, so how fully this happens depends on the
agent following those instructions. [The MCP tools](mcp-tools.md) lists every
tool and its input.

## Which tools are listed

The server lists only the tools that can work right now, and tells the client
when the list changes.

- `reflect` is listed only in a funded parent session, so screening never asks
  you for money on its own.
- `proposeTraits` and `evolve` are listed in parent sessions. A parent can still
  propose when screening has used up the allowance.
- `check` is hidden while Traits is paused.
- `dismiss`, `inspect` and `setAllowance` are always listed.

A **child session** is one opened by an agent that Traits started itself, for a
prelude, a review or a fix. Traits marks them with `TRAITS_SESSION_ID`, and they
cannot reflect, propose or evolve.

The server rechecks the list after every call and whenever the shared database
changes, such as another worktree raising the allowance. It watches the SQLite
file and schedules a wake-up for when expiring usage will restore funding. Where
file watching is unavailable, changes from another process are picked up on the
next call or list request.

## Pausing and resuming

The first check that needs to spend asks how much the decision model may spend
in any seven days, and a check that runs out asks whether to add more. Declining
either prompt **pauses** Traits: `check` and `reflect` are hidden across
worktrees and restarts, while usage and the limit are kept. Cancelling a prompt
without choosing pauses prompting only for that session.

Ask your agent to "resume Traits". It calls `setAllowance`, which asks for a
limit if funding is needed, or resumes without raising it if funds have become
available. `npx traits allowance set --usd 2.50` works too, and
`npx traits allowance status` shows the `paused` flag. See [cost](allowance.md).

## Questions

Traits asks you three kinds of question: how much to allow, what to do about
missing prices, and which proposed changes to adopt. With
`"elicitation": "auto"`, the default, it uses MCP forms where the harness
supports them, and otherwise has the agent ask with its question UI or in chat.
For a delegated allowance question, the agent submits your answer to
`setAllowance` with the one-use request ID it was given.

Set `"elicitation": "client"` in `traits.json` to always ask through the agent,
for harnesses that answer forms silently.

## Several sessions at once

Every session in every worktree of a repository shares one
[local database](local-database.md), with its saved decisions, allowance and
settings. A decision one session pays for is reused by all of them, and the
allowance caps their combined spending. Writes to trait files and the journal
are coordinated by a lock on the project. The sessions never talk to each other:
the database is the only thing they share. See
[how processes stay in step](local-database.md#how-processes-stay-in-step).

## Updates

Once a day, the server checks npm for a later release of Traits and, when there
is one, tells the agent, which passes it on. Checks keep working in the
meantime. To upgrade, update the package and restart the server, or have your
agent follow `SETUP.md`; see [troubleshooting](troubleshooting.md#upgrading).
