---
title: MCP tools
description: The Traits MCP tools, and when the server lists each one.
section: Reference
order: 2
---

# MCP tools

The server tells the agent how to use its tools when it starts: reflect on each
message, propose what is worth keeping, and check after every change. Clients
decide when to call tools, so automatic coverage depends on the client following
those instructions. [Traits in your agent](mcp.md) walks through the loop.

| Tool            | What it does                                                            | Listed                     |
| --------------- | ----------------------------------------------------------------------- | -------------------------- |
| `reflect`       | Screens a message for a lasting preference and finds related traits.    | Parent sessions, while on  |
| `proposeTraits` | Asks you to approve drafted changes, after comparing them for tensions. | Parent sessions, while on  |
| `evolve`        | Adds, edits, splits, merges, renames or removes traits, with a reason.  | Parent sessions, while on  |
| `acquire`       | Returns the next acquired trait to review, and records the ruling.      | Parent sessions, while on  |
| `check`         | Checks files against traits and reports suspicions.                     | While on                   |
| `dismiss`       | Marks verified false positives from the latest check as passing.        | While on                   |
| `inspect`       | Reads the last successful check without running it again.               | While on                   |
| `disable`       | Turns Traits off, hiding every tool but `enable`.                       | Parent sessions, while on  |
| `enable`        | Turns Traits back on.                                                   | Parent sessions, while off |

A child session is one an agent started by Traits opens, such as during a
prelude or a fix. Traits is on until `disable` turns it off. The server rechecks
which tools to list after every call and notifies the client when the list
changes.

## reflect

Call it for every user message or review comment, except those that only say to
proceed, retry or stop or that answer a trait proposal, in the same step as the
first other tool calls. It takes a summary of the message as `insight`, up to
4,000 characters, without secrets, personal details or raw transcripts, and asks
the decision model whether it holds a lasting preference. Its `outcome` is
`None` for routine messages, `Skipped` when screening went unanswered, or
`Draft` with the existing traits it may repeat, contradict or refine and the
directories that hold traits, and `next`, the steps for drafting the change.
Screening asks the decision model, which [costs](cost.md) a little on every
message. It never changes traits.

## proposeTraits

Submits every drafted change for approval in one call, one to four changes. A
new trait has only `after`, with a `directory`; a change to existing traits
lists the files it replaces in `before` and their complete replacements in
`after`. Each change is compared with the traits it keeps. A change in tension
with them isn't asked yet: the result lists the tensions, `next` says how to
draft alternatives, and the agent calls again with
`{ "change": …, "alternatives": [ … ] }`, one to three alternatives. You decide
on each change separately. A change that would save a trait in a directory Git
ignores, such as `node_modules`, fails before you are asked. It never saves
traits.

## evolve

Applies an approved change. `evolution` gives existing workspace-relative trait
paths in `before`, complete definitions in `after`, and a `reason`. Omit
`before` to create traits and `after` to delete them. `expected` passes the file
versions `proposeTraits` returned, so the save fails if a file changed since.
`dismissals` records tensions you chose to keep both traits of, exactly as
`proposeTraits` returned them. It returns the paths read and written. When the
change was saved in a submodule, `next` has the agent tell you that it still has
to be committed and pushed there.

## acquire

Call it when the user asks to take traits from a submodule, a package or another
directory, or when [acquired traits](sharing.md) await review. It takes the next
trait without a ruling and returns it as `analysis`: its `candidate`, with the
definition and digest, the traits already checked against that it duplicates,
contradicts or overlaps in `tensions`, and the files it would flag in `preview`.
A trait that duplicates another, or that has a prelude, has no `preview`: it is
not checked against until it is enabled, so a prelude never has an agent act on
a definition you have not approved.

Like `proposeTraits`, it returns the question as a `prompt` for the agent to
relay, and the agent calls again with `ruling`: the candidate's `path` and
`digest` and whether it is `enabled`. A ruling is refused when the path is not
an acquired trait or the definition has changed since it was shown. With
`"elicitation": "form"` and a client that has forms, it asks you in a form
instead and records your answer itself, returned as `recorded`. After a trait is
enabled, the agent checks against it and settles what it flags before calling
again for the next.

A reply carries `next` when there is a step for the agent to take, such as how
to answer the `prompt`.

It also changes a ruling already given. Ask your agent to enable or disable one
acquired trait and it calls `acquire` with a `ruling` that has the `path` and no
`digest`, which is recorded on the definition the file holds now.

Give `directory` the first time traits are taken from a place. Rulings are saved
in `traits-lock.json`, and those that no longer apply are dropped from it and
listed in `removed`. `remaining` counts the traits still without a ruling.
Comparing and checking a candidate ask the decision model, which
[costs](cost.md) as any check does.

## check

Checks files against traits. Call it after any change, including the agent's own
fixes. It returns `{ report }`, omitted when nothing needs attention. The report
lists each file's suspicions and incomplete checks, uncertain matches grouped by
trait, pairs of traits that contradict each other, which aren't checked until
resolved, and the number of trait pairs that could not be compared.
`verbose: true` adds every assessed segment with its scores and verdict. Results
are cached per file, except for traits with [preludes](preludes.md).

A reply carries `next` only when the report holds suspicions, contradictions or
incomplete checks, with one short step for each. The step for suspicions tells
the agent to fix or dismiss them and check again. Uncertain matches get no step.

`files` and `traits` narrow one check to some of the files and traits the
project selects. Each takes one workspace-relative path or glob, or a list of
them, and a directory stands for everything under it. A `traits` pattern that
matches no trait file fails. A narrowed check says nothing about the rest, and
unchanged files cost nothing to recheck, so narrow to iterate on one trait or
one area and finish with a check that gives neither.

## dismiss

Marks verified false positives from the latest report as passing. Give each
finding's ID once, with concrete evidence of up to 2,000 characters, and only
for findings marked dismissible. A dismissal passes the finding's location, or
the whole file, until the file or the trait's criteria change. It returns the
accepted IDs and the rejected ones with a reason: `Stale`, `Duplicate`,
`NotDismissible` or `Unreadable`. A reply carries `next` when an ID is stale.
See [settling findings](fixing.md#through-mcp).

## inspect

Reads the last successful check in the session: passes, suspicions, accepted
dismissals, incomplete checks, filter exclusions and baseline passes. It reads
no files and calls no model. `path`, `trait` and `location` narrow it to one
input file, one trait file or an overlapping range, with one-based lines and an
exclusive end.

## enable and disable

`disable` turns Traits off for the repository and its worktrees: every tool but
`enable` is hidden, across restarts, until `enable` turns it back on. Neither
takes any input. The agent calls `disable` when you ask to turn Traits or trait
checking off, and `enable` when you ask for trait checking again. The CLI and
child sessions are unaffected.
