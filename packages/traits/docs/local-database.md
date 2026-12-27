---
title: Saved decisions
description: Where decisions live, and how to share, seed and prune them.
section: Running Traits
order: 3
---

# Saved decisions

Traits keeps a local database, `traits.sqlite`, at the root of the main working
tree, and every linked worktree of the repository uses it. It holds finished
assessments, dismissals, the allowance and usage, the journal setting and the
locks that coordinate processes. Saved decisions are keyed by content, so a
worktree reuses what any other has decided about the same file and trait.

To keep the database somewhere else, set `TRAITS_DATABASE_DIR` to the directory
that should hold `traits.sqlite`. The GitHub Action uses it to give each run a
database of its own.

Traits identifies the checked file by workspace path and content digest. It
identifies the trait by workspace path and by a digest of its subject,
assertion, purpose and optional Markdown body. The decision model sees all four,
including examples in the body. Moving a trait or editing any of those fields
invalidates reuse. Changes to the name or filters alone preserve saved
decisions.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`. SQLite can create a
temporary rollback journal during writes and removes it on commit.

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

## Taking the existing codebase as the baseline

To start using Traits in a codebase you trust and check only what changes
afterwards, take the codebase as it stands as the baseline:

```sh
traits baseline
```

`traits baseline` asks no model and costs nothing. It records each file that a
check would assess as passing each trait that applies to it, including traits
with preludes. A baseline pass holds for the same file content, trait criteria
and decision model, like a saved decision. Editing a file brings the usual check
back for the whole file, and editing a trait's criteria, adding a trait or
changing the model brings it back for every file. Widening a trait's `path` or
`content` filter brings it back for the files the filter newly matches. Run
`traits baseline` again to take the codebase as it then stands.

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
longer checked, of traits that no longer exist, of decision models other than
the configured one and of earlier versions of files and of traits' criteria.
Dismissals are deleted with their assessments.

It also deletes the saved comparisons of traits that
[`traits tensions`](tensions.md) would not reuse.

Returning to a deleted version, such as by switching branches or reverting, asks
the decision model again. The worktrees of a repository share the database, so
pruning from one checkout also deletes what only another worktree would reuse.
