---
title: The local database
description: Where decisions are saved, and how they move between machines.
section: Running Traits
order: 3
---

# The local database

Every answer the decision model gives is saved in `traits.sqlite`, a SQLite
database at the root of the main working tree. A check reads it before it asks
the model anything, and asks only about what it cannot answer. The CLI, the MCP
server in each agent session and every linked worktree of the repository share
that one file, so a decision paid for in one place is reused in all of them.

Besides decisions, it holds dismissals, the baseline, the comparisons between
traits and whether Traits is [turned off](mcp.md#turning-traits-on-and-off).

## Why a file

Asking the model is the only part of Traits that costs money and time, so every
decision is kept, keyed by what was judged and not by where or when; see
[saved decisions](how-checks-work.md#saved-decisions). Decisions for earlier
versions of a file are kept too, so switching back to a branch costs nothing.

Traits is never one long-lived program: a harness starts an MCP server for each
session, the CLI runs and exits, and CI starts from nothing. A file needs no
service to install or keep alive. Each answer is saved as its request returns,
so a check stopped by an error or a closed terminal keeps everything it
finished.

The database lives on your machine and Git does not track it.

## Where it lives

The database is at the root of the main working tree, and every linked worktree
of the repository uses it. To keep it somewhere else, set `TRAITS_DATABASE_DIR`
to the directory that should hold `traits.sqlite`.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`.

## Upgrades

When a release changes the tables, Traits upgrades the database the next time it
opens it. An earlier release cannot open an upgraded database.

Before an upgrade, Traits saves a copy of a database that holds decisions in its
data directory, outside the repository, and keeps only the copy from the last
upgrade. An upgrade that fails leaves the database as it was and says where the
copy is.

Traits leaves a database it does not recognize untouched and says what is wrong.
Your agent can repair it with
[Check the local databases](../SETUP.md#check-the-local-databases).

## Pulling decisions from the GitHub Action

A fresh checkout has no saved decisions, so its first check pays for every file
and trait even when [the GitHub Action](github-action.md) has already decided
them. Add the action's decisions to the local database with:

```sh
traits pull                      # the action's default cache-key
traits pull --cache-key nightly  # another cache-key
```

`traits pull` downloads the newest decisions a run of the repository itself
uploaded, with their dismissals and baseline. Decisions already saved locally
are kept. It needs the [GitHub CLI](https://cli.github.com), `gh`, signed in
with access to the repository.

## Why local decisions are not shared

Decisions move in one direction, from the GitHub Action to your machine. A
decision made during a local check stays in your own `traits.sqlite`, so CI and
your teammates' machines ask the model again about a file and trait you have
already paid for.

This is deliberate. A saved decision stands in for asking the model. A decision
made in CI comes from a run the repository controls. One made on a laptop does
not, and nothing can show that its row was not edited or written by hand. A
single uploaded pass would let a file through every later check without being
judged, so there is no option to upload local decisions.

To keep the cost down, run `traits pull` after the action has checked a branch,
and work from a [baseline](#taking-the-existing-codebase-as-the-baseline) in a
codebase you trust.

## Taking the existing codebase as the baseline

To start using Traits in a codebase you trust and check only what changes
afterwards, take the codebase as it stands as the baseline:

```sh
traits baseline
```

`traits baseline` passes each segment for each applicable trait without a model
request. An edit brings back the usual check for segments with new text. Moving
the file or changing the trait's criteria also ends a pass. Switching models
keeps passes. Run `traits baseline` again to include new segments.

The baseline stays on your machine. For a baseline in CI, run
[the GitHub Action](github-action.md) once with `baseline: "true"`, then bring
it to other machines with `traits pull`.

## Pruning saved assessments

Traits never deletes saved assessments on its own, so the database grows as
files and traits change. Delete the ones the current checkout cannot reuse with:

```sh
traits prune --dry-run   # print what would be deleted
traits prune             # delete it
```

A dry run can cache segment boundaries for the files it reads. It deletes
nothing.

`traits prune` deletes decisions for other models, along with decisions and
passes for segments or criteria the checkout no longer contains. It keeps
dismissals and baseline passes when only the model changed. Returning to a
deleted version, such as by switching branches, asks the decision model again.
The worktrees of a repository share the database, so pruning from one checkout
also deletes what only another worktree would reuse.
