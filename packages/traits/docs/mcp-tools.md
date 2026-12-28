---
title: MCP tools
description: The Traits MCP tools, and when the server lists each one.
section: Reference
order: 2
---

# MCP tools

The server tells the agent how to use its tools when it starts: reflect on each
message first, propose what is worth keeping, and check after every change.
Clients decide when to call tools, so automatic coverage depends on the client
following those instructions. [Traits in your agent](mcp.md) walks through the
loop.

| Tool            | What it does                                                            | Listed                         |
| --------------- | ----------------------------------------------------------------------- | ------------------------------ |
| `reflect`       | Screens a message for a lasting preference and finds related traits.    | Funded parent sessions only    |
| `proposeTraits` | Asks you to approve drafted changes, after comparing them for tensions. | Parent sessions                |
| `evolve`        | Adds, edits, splits, merges, renames or removes traits, with a reason.  | Parent sessions                |
| `inherit`       | Returns the next shared trait to review, and records the ruling.        | Unpaused parent sessions       |
| `check`         | Checks files against traits and reports suspicions.                     | Unless the allowance is paused |
| `dismiss`       | Marks verified false positives from the latest check as passing.        | Always                         |
| `inspect`       | Reads the last successful check without running it again.               | Always                         |
| `setAllowance`  | Submits an answer to an allowance prompt, or resumes Traits.            | Always                         |

A child session is one an agent started by Traits opens, such as during a
prelude or a fix. The allowance is paused when you decline a funding prompt or
missing prices block spending. The server rechecks which tools to list after
every call and when the allowance changes, and notifies the client when the list
changes.

## reflect

Call it first for every user message or review comment. It takes a summary of
the message as `insight`, up to 4,000 characters, without secrets, personal
details or raw transcripts, and asks the decision model whether it holds a
lasting preference. Its `outcome` is `None` for routine messages, `Skipped` when
screening went unanswered, or `Draft` with the existing traits it may repeat,
contradict or refine, the directories that hold traits, and instructions for
drafting the change. Screening counts against the [allowance](allowance.md). It
never changes traits.

## proposeTraits

Submits every drafted change for approval in one call, one to four changes. A
new trait has only `after`, with a `directory`; a change to existing traits
lists the files it replaces in `before` and their complete replacements in
`after`. Each change is compared with the traits it keeps. A change in tension
with them isn't asked yet: the result lists the tensions with instructions to
draft alternatives, and the agent calls again with
`{ "change": …, "alternatives": [ … ] }`, one to three alternatives. You decide
on each change separately. It never saves traits.

## evolve

Applies an approved change. `evolution` gives existing workspace-relative trait
paths in `before`, complete definitions in `after`, and a `reason`. Omit
`before` to create traits and `after` to delete them. `expected` passes the file
versions `proposeTraits` returned, so the save fails if a file changed since.
`dismissals` records tensions you chose to keep both traits of, exactly as
`proposeTraits` returned them. It returns the paths read and written. With
[the journal](cli.md#traits-journal) on, every version and the reason are
recorded.

## inherit

Call it when the user asks to take traits from a submodule, a package or another
directory, or when [shared traits](sharing.md) await review. It takes the next
trait without a ruling and returns it as `next`: its `candidate`, with the
definition and digest, the traits already checked against that it duplicates,
contradicts or overlaps in `tensions`, and the files it would flag in `preview`.
A trait that duplicates another, or that has a prelude, has no `preview`: it is
not checked against until it is enabled, so a prelude never has an agent act on
a definition you have not approved.

Like `proposeTraits`, it asks you in a form when the client has one, and records
your answer itself, returned as `recorded`. Otherwise it returns the question as
a `prompt` for the agent to relay, and the agent calls again with `ruling`: the
candidate's `path` and `digest` and whether it is `enabled`. A ruling is refused
when the path is not a shared trait or the definition has changed since it was
shown. After a trait is enabled, the agent checks against it and settles what it
flags before calling again for the next.

It also changes a ruling already given. Ask your agent to enable or disable one
shared trait and it calls `inherit` with a `ruling` that has the `path` and no
`digest`, which is recorded on the definition the file holds now.

Give `directory` the first time traits are taken from a place. Rulings are saved
in `traits.json`, and those that no longer apply are dropped from it and listed
in `removed`. `remaining` counts the traits still without a ruling. Comparing
and checking a candidate count against the [allowance](allowance.md).

## check

Checks files against traits. Call it after any change, including the agent's own
fixes. It returns `{ report }`, omitted when nothing needs attention. The report
lists each file's suspicions and incomplete checks, uncertain matches grouped by
trait, pairs of traits that contradict each other, which aren't checked until
resolved, and the number of trait pairs that could not be compared.
`verbose: true` adds every assessed segment with its scores and verdict. Results
are cached per file, except for traits with [preludes](preludes.md).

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
`NotDismissible` or `Unreadable`. See
[settling findings](fixing.md#through-mcp).

## inspect

Reads the last successful check in the session: passes, suspicions, accepted
dismissals, incomplete checks, filter exclusions and baseline passes. It reads
no files, calls no model and uses no allowance. Filter by input path, trait file
path or an overlapping location, with one-based lines and an exclusive end.

## setAllowance

Submits your explicit answer to an allowance prompt from `check` or
`setAllowance`, using the same `requestId`, or resumes Traits when you ask.
`configureUnpriced: true` asks how to handle missing prices without changing the
limit. Amounts are in US dollars; the agent never infers one.
