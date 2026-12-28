---
title: Approving traits
description: How a drafted change reaches you, and what approving it does.
section: Teaching your agent
order: 2
---

# Approving traits

Your agent never changes a trait on its own. It drafts a change, puts it to you
with `proposeTraits`, and writes it with `evolve` only once you approve it.

## Changes

Every change replaces some trait files with others, with a reason:

- `before` lists the workspace-relative paths of the trait files it replaces.
- `after` lists the complete definitions that take their place, each with a
  `directory` where it needs one.

A change with only `after` adds traits. One replacement for one file revises it,
one for several merges them, several for one splits it, and a change with only
`before` removes them.

```json
{
  "after": [
    {
      "directory": "style.traits",
      "trait": {
        "name": "document-type-aliases",
        "subject": "Domain comments on type aliases paired with a value of the same name.",
        "assertion": "Attach the comment as JSDoc above the type alias.",
        "purpose": "Show the domain explanation when readers hover over the type."
      }
    }
  ],
  "reason": "Hover should show the domain explanation."
}
```

## Proposing

The agent passes every pending change to `proposeTraits` in one call, including
changes left pending by earlier messages. Traits compares each trait a change
would write with every trait the change keeps, the way
[`traits tensions`](tensions.md) does, reusing saved answers. Without funding or
a working setup, the changes are shown without that comparison.

You are then asked about up to four changes at once, without anything being
written. Each question says what the change replaces and names any trait it
would still be in tension with, and has one checkbox per change. Separate
proposals cannot replace or write the same file, so overlapping edits are
combined or offered as alternatives.

### Settling tensions first

A change that would be in tension with existing traits is not put to you
straight away. `proposeTraits` returns a `Reconcile` status listing each such
change with its tensions, and asks the agent for one to three alternatives that
settle them:

- for a duplicate, keeping one trait or merging the two;
- for a contradiction, keeping the trait the conversation supports, or narrowing
  one;
- for an overlap, extracting the shared practice into a trait of its own, or
  narrowing one.

The agent proposes again with each such change given as
`{ "change": …, "alternatives": [ … ] }`. Each alternative is compared like any
change, and the question shows the change as proposed, each alternative as
Option 1, 2 or 3 with any tension it would still leave, and two more answers.
**Keep both** saves the change as first proposed and records that its traits can
stand together, so the pair is not reported again until either trait's wording
changes. **Skip** drops the change.

## Adopting

For each change you approve, the agent calls `evolve` with it unchanged,
including the `expected` versions of the files it read. If any of them changed
since the proposal, the save fails before writing anything, and the agent reads
the new contents and proposes again. After adopting, it calls `check`.

Unchecked changes are dropped. Declining, cancelling or adopting nothing ends
the proposal, and so does a form that fails, which the agent reports.

`evolve` writes the trait files, and with [the journal](cli.md#traits-journal)
on records every version and the reason. It creates directories as needed;
nothing else does.

## Where a new trait goes

The agent proposes a destination with each new trait, and you approve it with
the change. It chooses from the collections that already exist, a dedicated
collection such as `style.traits`, or `"."` to place `<name>.trait.md` at the
repository root, judging by the repository's ownership and package conventions.
Conventions about traits themselves go in [metatraits](metatraits.md), with
`path` filters that match trait files. See
[filters and placement](filters-and-placement.md).

For a change to existing traits, leaving out `directory` keeps outputs with an
existing name in place and puts renamed or split outputs beside the first input.
To move a trait, the change lists its path in `before` and its complete
definition with the new `directory` in `after`. Traits in different files can
share a name, but every output needs a distinct path.

## Approval in your harness

By default, `"elicitation": "auto"` in `traits.json`, Traits asks through MCP
forms where the harness supports them. Elsewhere it has the agent ask with its
own question UI, or in chat, one question per change. Set
`"elicitation": "client"` to always ask through the agent, for harnesses that
answer forms silently. Either way, the agent needs your explicit approval before
it calls `evolve`.

## Editing by hand

Trait files are ordinary Markdown in your repository, so you can also edit them
directly and review them like code. Direct edits are not recorded in the journal
and skip the tension comparison until the next check.
