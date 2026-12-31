---
title: Approving traits
description: How a drafted change reaches you, and what approving it does.
section: Teaching your agent
order: 2
---

# Approving traits

Your agent never changes a trait on its own. It drafts a change, puts it to you
with `proposeTraits`, and writes it with `evolve` only once you approve it.

A change replaces some trait files with others, with a reason. It can add a
trait, revise one, merge several into one, split one into several, move one or
remove it.

## Proposing

The agent proposes every pending change in one call. Traits compares each trait
a change would write with every trait the change keeps, the way
[`traits tensions`](tensions.md) does, reusing saved answers.

You are then asked about up to four changes at once, and decide on each
separately. Each question says what the change replaces. Nothing is written yet.

### Settling tensions first

A change that would be in tension with existing traits is not put to you
straight away. Traits first asks the agent for one to three alternatives that
settle the tension:

- for a duplicate, keeping one trait or merging the two;
- for a contradiction, keeping the trait the conversation supports, or narrowing
  one;
- for an overlap, extracting the shared practice into a trait of its own, or
  narrowing one.

The question then shows the change as proposed, each alternative with any
tension it would still leave, and two more answers. **Keep both** saves the
change as first proposed and records that its traits can stand together, so the
pair is not reported again until either trait's wording changes. **Skip** drops
the change.

## Adopting

For each change you approve, the agent calls `evolve`, which writes the trait
files and creates directories as needed, and then calls `check`. If a trait file
changed since the proposal, the save fails before writing anything, and the
agent reads the new contents and proposes again. Changes you do not approve are
dropped.

## Where a new trait goes

The agent proposes a destination with each new trait, and you approve it with
the change. It chooses from the collections that already exist, a dedicated
collection such as `style.traits`, or a collection next to the code it covers,
judging by the repository's ownership and package conventions. See
[choosing a collection](filters-and-placement.md#choosing-a-collection).

A revised trait stays where it is, and renamed or split traits go beside the
original.

## Approval in your harness

By default the agent asks you with its own question UI, or in chat. Set
`"elicitation": "form"` in `traits.json` to be asked through MCP forms where the
harness supports them; see [questions](mcp.md#questions). Either way, the agent
needs your explicit approval before it calls `evolve`.

## Editing by hand

Trait files are ordinary Markdown in your repository, so you can also edit them
directly and review them like code. Direct edits skip the tension comparison
until the next check.
