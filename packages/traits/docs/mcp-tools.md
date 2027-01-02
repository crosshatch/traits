---
title: MCP tools
description: The Traits MCP tools, and what each one does.
section: Reference
order: 2
---

# MCP tools

The server tells the agent how to use its tools when it starts, and each tool
describes its own input. This page says what each one is for.
[Traits in your agent](mcp.md) walks through the loop.

| Tool            | What it does                                                            |
| --------------- | ----------------------------------------------------------------------- |
| `reflect`       | Screens a message for a lasting preference and finds related traits.    |
| `proposeTraits` | Asks you to approve drafted changes, after comparing them for tensions. |
| `evolve`        | Adds, edits, splits, merges, renames or removes traits, with a reason.  |
| `acquire`       | Returns the next acquired trait to review, and records the ruling.      |
| `check`         | Checks files against traits and reports suspicions.                     |
| `dismiss`       | Marks verified false positives from the latest check as passing.        |
| `inspect`       | Reads the last successful check without running it again.               |
| `disable`       | Turns Traits off, hiding every tool but `enable`.                       |
| `enable`        | Turns Traits back on.                                                   |

An agent that Traits starts itself, for `traits check --review`, gets only
`check`, `dismiss` and `inspect`.

## reflect

Called for every user message or review comment, except those that only say to
proceed, retry or stop or that answer a trait proposal. It takes a summary of
the message, without secrets, personal details or raw transcripts, and asks the
decision model whether it holds a lasting preference. When it does, the reply
names the existing traits the feedback may repeat, contradict or refine, and the
agent drafts a change. It never changes traits. See
[learning from feedback](reflect.md).

## proposeTraits

Submits one to four drafted changes for your approval in one call. Each change
is compared with the traits it keeps, and a change in tension with them comes
back to the agent for alternatives before you are asked. You decide on each
change separately. A change that would save a trait in a directory Git ignores,
such as `node_modules`, fails before you are asked. It never saves traits. See
[approving traits](adopting.md).

## evolve

Applies an approved change: the trait files it replaces, their complete
replacements and a reason. The save fails if a file changed since it was
proposed. When the change was saved in a submodule, the agent tells you that it
still has to be committed and pushed there.

## acquire

Called when you ask to take traits from a submodule, a package or another
directory, or when [acquired traits](sharing.md) await review. It returns the
next trait without a ruling: its definition, the traits already checked against
that it duplicates, contradicts or overlaps, and the files it would flag. The
agent relays the question and calls again with your ruling, which is saved in
`traits-lock.json`. After a trait is enabled, the agent checks against it and
settles what it flags before moving to the next.

It also changes a ruling already given, when you ask your agent to enable or
disable one acquired trait. Comparing and checking a candidate ask the decision
model, which [costs](cost.md) as any check does.

## check

Checks files against traits. The agent calls it after any change, including its
own fixes. The report lists each file's suspicions and incomplete checks,
uncertain findings grouped by trait, and pairs of traits that contradict each
other, which aren't checked until resolved. `verbose` adds every assessed
segment with its scores and verdict.

`files` and `traits` narrow one check to some of the files and traits the
project selects, as paths or globs. A narrowed check says nothing about the
rest, and unchanged files cost nothing to recheck, so the agent narrows to
iterate on one trait or one area and finishes with a full check.

## dismiss

Marks verified false positives from the latest report as passing, each by its
finding ID with concrete evidence. A dismissal passes the finding's location, or
the whole file, until the segment, file path or trait criteria change. See
[settling findings](fixing.md#through-mcp).

## inspect

Reads the last successful check in the session, narrowed by file, trait or
source range. It reads no files and calls no model.

## enable and disable

`disable` turns Traits off for the repository and its worktrees: every tool but
`enable` is hidden, across restarts, until `enable` turns it back on. The agent
calls `disable` when you ask to turn Traits or trait checking off, and `enable`
when you ask for trait checking again. The CLI is unaffected.
