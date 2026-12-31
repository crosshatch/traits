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

1. Call [`reflect`](reflect.md) on your messages, alongside its first step.
2. Draft what is worth keeping and [propose it](adopting.md) for your approval.
3. Call [`check`](how-checks-work.md) after changing the project, and
   [settle](fixing.md) what it finds before reporting the work done.

Clients decide when to call tools, so how fully this happens depends on the
agent following those instructions. [The MCP tools](mcp-tools.md) lists every
tool.

The server is the only way Traits has code or traits changed. Your agent makes
each change, and each change to a trait needs your approval. The CLI reports and
records rulings; see [who does what](introduction.md#who-does-what).

## Turning Traits on and off

Traits is on until you turn it off. Ask your agent to turn Traits off and it
calls `disable`: every tool but `enable` is hidden, so the others take no room
in the agent's context, across the repository's worktrees and across restarts.
The CLI keeps working, and so does `traits check --review`.

Ask your agent for trait checking to turn it back on. It calls `enable`, and the
other tools return.

Traits does not cap what the decision model spends. Set a limit with your model
provider. See [cost](cost.md).

## Questions

Traits asks you which proposed changes to adopt. With `"elicitation": "agent"`,
the default, the agent asks with its question UI or in chat, which works in
every harness.

Set `"elicitation": "form"` in `traits.json` to be asked through MCP forms
instead, where the harness supports them. The agent still asks where it does
not. Some harnesses answer forms themselves without showing them, which ends a
proposal as if you had declined it, so use `form` only where you have seen the
forms appear.

## Several sessions at once

Every session in every worktree of a repository shares one
[local database](local-database.md), so a decision one session pays for is
reused by all of them, and two sessions never write the same trait file at once.

## Updates

Once a day, the server checks npm for a later release of Traits and, when there
is one, tells the agent, which passes it on. Checks keep working in the
meantime. To upgrade, update the package and restart the server, or have your
agent follow `SETUP.md`; see [troubleshooting](troubleshooting.md#upgrading).
