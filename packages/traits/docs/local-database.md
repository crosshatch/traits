---
title: The local database
description: The one file every Traits process shares, and why.
section: Running Traits
order: 3
---

# The local database

Every part of Traits works from one file: `traits.sqlite`, a SQLite database at
the root of the main working tree. The CLI, the MCP server in each agent
session, the agents Traits starts for preludes and reviews, and every linked
worktree of the repository open that same file. It has three roles.

- **The decision store.** Every answer the decision model gives is saved here,
  along with dismissals, the baseline and the comparisons between traits. A
  check reads the store before it asks the model anything, and asks only about
  what the store cannot answer.
- **The target for hydration.** Decisions made somewhere else reach a machine by
  being added to this file.
  [`traits pull`](#pulling-decisions-from-the-github-action) adds the ones
  [the GitHub Action](github-action.md) made,
  [`traits baseline`](#taking-the-existing-codebase-as-the-baseline) adds a pass
  for the codebase as it stands, and each run of the action starts from a
  snapshot of the file and uploads a new one.
- **The point of coordination.** Traits processes never talk to each other. They
  agree by reading and writing this file, which holds the settings they share
  and the locks that order their writes.

## What it holds

| Kept                           | So that                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Assessments and their segments | A file and trait decided once are not decided again. See [how checks work](how-checks-work.md#saved-decisions). |
| Dismissals                     | A finding shown to be a false positive stays passed. See [settling findings](fixing.md).                        |
| The baseline                   | A codebase you trust is not paid for.                                                                           |
| Comparisons between traits     | [Tensions](tensions.md) are worked out once for each pair of traits.                                            |
| Settings                       | Turning Traits [off](mcp.md#turning-traits-on-and-off) holds in every worktree.                                 |
| Locks                          | Two processes never write the same trait file at once.                                                          |

## Why one SQLite file

**A decision is paid for, so it is kept and shared.** Asking the model is the
only part of Traits that costs money and time. A saved decision is keyed by what
was judged, not by where or when: the file's path and content, the trait's
criteria, and the decision model. Any process that meets the same three reuses
it, whatever worktree, branch or session it runs in. Decisions for earlier
versions are kept too, so switching back to a branch costs nothing.

**There is no service to run.** Traits is never one long-lived program. A
harness starts an MCP server for each session, the CLI runs and exits, an agent
that Traits starts opens a server of its own, and CI starts from nothing. A
daemon would have to be installed, started, found and kept alive by all of them.
A file needs none of that, and SQLite gives every process that opens it the same
transactions.

**Work is never lost.** Each answer is saved in its own transaction as its
request returns. A check stopped by an error or a closed terminal keeps
everything it finished, and the next check, from any process, asks only for the
rest.

**Decisions travel as rows.** Because rows are keyed by content, moving
decisions between machines is copying rows from one database into another.
Nothing is translated, and nothing already saved is replaced. That is all
`traits pull` and the action's snapshots do, and it is why a decision made in CI
is reused on a laptop. They travel one way only: see
[why local decisions are not shared](#why-local-decisions-are-not-shared).

**Your code stays where it is.** The database lives on your machine and Git does
not track it. Nothing about your files is sent anywhere to keep processes in
step.

## How processes stay in step

- **Writes are short transactions.** SQLite lets one process write at a time,
  and the others wait their turn. Model requests are never made inside a
  transaction, so a write holds the database for milliseconds.
- **Saves agree with each other.** Two processes that save a decision for the
  same file, trait and model write the same row. A partial save never takes away
  what another process has completed.
- **Spending is counted once.** Every request's cost goes into the shared usage,
  and every process reads the latest total before it starts paid work. A change
  to the limit applies only if the limit is still the one that process read, so
  two sessions cannot overwrite each other's answer. A limit of `0` set in one
  session turns the MCP tools off in all of them.
- **Changes to traits are ordered.** A change to a trait file takes a lock, a
  row naming the process that holds it. Other processes wait, and take the lock
  over if its holder has died.
- **A new database is set up once.** Processes that start together on an empty
  file create its tables under the write lock, so only one of them does.
- **Sessions notice each other.** Each MCP server rereads the file after a call
  and updates the tools it lists when another process turned Traits off or on.

One thing is not coordinated. Checks that start at the same moment on the same
undecided file can each ask the model, and both answers are saved without
conflict.

## Room to grow

Whatever Traits needs to share between processes becomes a table in this file,
as the settings, the comparisons between traits and the locks are. Whatever
needs to move between machines is hydrated into it, as CI decisions are. A new
integration takes part by opening the file, and inherits the saved decisions,
the settings and the locks without any work of its own.

## Upgrades

When a release changes the tables, Traits upgrades the database the next time it
opens it. It first saves a copy beside the database as
`traits.sqlite-before-<migration>`, adding a number if that name is taken, then
makes every change in one transaction. If anything fails, the database stays as
it was. The copy is what the earlier release can still open. Delete it once you
no longer need to go back.

Traits does not guess at a database it does not recognize: one from a later
release, one whose tables differ from the version it records, or one with tables
and no version. It leaves the file untouched and says what is wrong, and your
agent can repair it with
[Check the local databases](setup.md#check-the-local-databases).

## Where it lives

The database is at the root of the main working tree, and every linked worktree
of the repository uses it. To keep it somewhere else, set `TRAITS_DATABASE_DIR`
to the directory that should hold `traits.sqlite`. The GitHub Action uses it to
give each run a database of its own.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`. The second covers
the copies saved before upgrades and the temporary rollback journal that SQLite
creates during writes and removes on commit.

## What identifies a decision

Traits identifies the checked file by workspace path and content digest. It
identifies the trait by a digest of its file path, subject, assertion, purpose
and optional Markdown body alone. The decision model sees all five, including
examples in the body. Editing any of those fields, or moving or renaming the
trait file, invalidates reuse. Changing the trait's name or filters preserves
saved decisions and dismissals.

## Pulling decisions from the GitHub Action

A fresh checkout has no saved decisions, so its first check pays for every file
and trait even when [the GitHub Action](github-action.md) has already decided
them. Add the action's decisions to the local database with:

```sh
traits pull                      # the action's default cache-key
traits pull --cache-key nightly  # another cache-key
```

`traits pull` downloads the newest `traits-decisions-<cache-key>` artifact that
a run of the repository itself uploaded and adds its assessments, with their
dismissals and baseline, to `traits.sqlite`. Assessments already saved locally
are kept as they are, apart from joining the baseline when they are in the
action's. It needs the [GitHub CLI](https://cli.github.com), `gh`, signed in
with access to the repository, and takes the repository from the checkout's
remotes. A check reuses a pulled decision only for the same file content, trait
criteria and decision model.

## Why local decisions are not shared

Decisions move in one direction, from the GitHub Action to your machine. A
decision the model makes during a local check is saved in your own
`traits.sqlite` and nowhere else. It is never added to the snapshot the action
keeps for the repository, so CI and your teammates' machines ask the model again
about a file and trait you have already paid for.

This is deliberate. A saved decision stands in for asking the model, and the
repository's snapshot is what every run of the action and every `traits pull`
relies on. A decision made in CI comes from a run the repository controls. One
made on a laptop does not, and nothing can show that its row was not edited or
written by hand, so it cannot be trusted on anyone else's behalf. A single
uploaded pass would let a file through every later check without being judged.

For the same reason there is no option to upload local decisions. Any override
would let one machine weaken the snapshot for everyone who relies on it.

The price is that local development pays for decisions CI makes again, and the
other way round until you pull. To keep it down, run `traits pull` after the
action has checked a branch, and work from a
[baseline](#taking-the-existing-codebase-as-the-baseline) in a codebase you
trust. A way to save every decision while keeping this protection for an
organization or team is being worked on.

## Taking the existing codebase as the baseline

To start using Traits in a codebase you trust and check only what changes
afterwards, take the codebase as it stands as the baseline:

```sh
traits baseline
```

`traits baseline` asks no model and costs nothing. It records each file that a
check would assess as passing each trait that applies to it, including traits
with preludes. [Oversized files](filters-and-placement.md#oversized-files) that
a check would skip are left out. A baseline pass holds for the same file
content, trait criteria and decision model, like a saved decision. Editing a
file brings the usual check back for the whole file, and editing a trait's
criteria, adding a trait or changing the model brings it back for every file.
Widening a trait's `path` or `content` filter brings it back for the files the
filter newly matches. Run `traits baseline` again to take the codebase as it
then stands.

The baseline is saved in `traits.sqlite`, which Git does not track, so it stays
on your machine. For a baseline in CI, run [the GitHub Action](github-action.md)
once with `baseline: "true"`, then bring it to other machines with
`traits pull`.

## Pruning saved assessments

Traits never deletes saved assessments on its own, so the database grows as
files and traits change. Delete the ones the current checkout cannot reuse with:

```sh
traits prune --dry-run   # print what would be deleted
traits prune             # delete it
```

`traits prune` keeps exactly what a check of the current checkout and
`traits.json` would reuse. It deletes the assessments of files that are no
longer checked, of decision models other than the configured one, of earlier
versions of files and of criteria that no trait holds now. Dismissals are
deleted with their assessments.

It also deletes the saved comparisons of traits that
[`traits tensions`](tensions.md) would not reuse.

Returning to a deleted version, such as by switching branches or reverting, asks
the decision model again. The worktrees of a repository share the database, so
pruning from one checkout also deletes what only another worktree would reuse.
