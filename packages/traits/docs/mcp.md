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
   [settle](fixing.md) what it finds before reporting the work done.

Clients decide when to call tools, so how fully this happens depends on the
agent following those instructions. [The MCP tools](mcp-tools.md) lists every
tool and its input.

The server is the only way Traits has code or traits changed. Your agent makes
each change, and each change to a trait needs your approval. The CLI reports and
records rulings; see [who does what](introduction.md#who-does-what).

## Which tools are listed

The server lists every tool while Traits is on, and tells the client when the
list changes.

- While the weekly limit is `0`, Traits is off and only `setAllowance` is
  listed, so the other tools take no room in the agent's context.
- `reflect`, `proposeTraits`, `evolve`, `acquire` and `setAllowance` are listed
  in parent sessions only.

A **child session** is one opened by an agent that Traits started itself, for a
prelude or a review. Traits marks them with `TRAITS_SESSION_ID`, and they cannot
reflect, propose or evolve.

The server rechecks the list after every call. A limit changed from another
worktree is picked up on this session's next call.

## Turning Traits on and off

The first call that needs to spend fails until a weekly limit is set, and tells
the agent to ask you how much the decision model may spend in any seven days.
The agent passes your answer to `setAllowance`. Answer `0`, or decline, and
Traits turns **off**: every tool but `setAllowance` is hidden across worktrees
and restarts, while usage is kept.

Ask your agent for trait checking to turn it back on. It asks for a weekly
amount and calls `setAllowance`, and the other tools return.
`npx traits allowance set --usd 2.50` works too.

When the limit is used up, Traits stays on. `reflect` skips screening, and
`check` returns what it could decide with a warning that the rest is incomplete.
The limit frees up as spending ages out, or you can give your agent a higher
amount. See [cost](allowance.md).

## Questions

Traits asks you which proposed changes to adopt. With `"elicitation": "agent"`,
the default, the agent asks with its question UI or in chat, which works in
every harness. The agent asks about the allowance itself.

Set `"elicitation": "form"` in `traits.json` to be asked through MCP forms
instead, where the harness supports them. The agent still asks where it does
not. Some harnesses answer forms themselves without showing them, which ends a
proposal as if you had declined it, so use `form` only where you have seen the
forms appear.

## Several sessions at once

Every session in every worktree of a repository shares one
[local database](local-database.md), with its saved decisions and allowance. A
decision one session pays for is reused by all of them, and the allowance caps
their combined spending. Writes to trait files are coordinated by a lock on the
project. The sessions never talk to each other: the database is the only thing
they share. See
[how processes stay in step](local-database.md#how-processes-stay-in-step).

## Updates

Once a day, the server checks npm for a later release of Traits and, when there
is one, tells the agent, which passes it on. Checks keep working in the
meantime. To upgrade, update the package and restart the server, or have your
agent follow `SETUP.md`; see [troubleshooting](troubleshooting.md#upgrading).
