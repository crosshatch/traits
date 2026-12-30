---
title: Sharing traits
description: Publish traits with a library, or share them across projects.
section: Writing traits
order: 7
---

# Sharing traits

A trait is a Markdown file, so traits are shared the way files are: in a Git
repository or inside a package. Traits has no registry of its own. A project
acquires traits with the tools it already uses, then decides which of them to
check against with `traits acquired`.

There are two common shapes:

- **A library ships traits with its code.** The traits say how to use the
  library, they are published in the same package, and a project gets the traits
  that match the version it installed.
- **A team or organization keeps traits in a repository.** Each project adds
  that repository as a Git submodule, and every project checks against the same
  practices.

## How acquired traits are enabled

On its own, Traits looks for trait files only among the files Git tracks or
would track. That leaves out ignored directories, such as `node_modules`, and
submodules. A trait in one of those places is checked against only once the
project enables it. A trait is an instruction to the model and to your agent, so
installing a package or updating a submodule never changes what is enforced
until someone has reviewed it.

Your agent reviews them with you. Ask it to acquire the traits of a place,
naming the directory:

```text
Acquire the traits in node_modules/some-library.
```

With the [`acquire`](mcp-tools.md#acquire) tool it goes through the traits one
at a time. For each it shows you the definition, the traits you already check
against that it duplicates, contradicts or overlaps, and the files it would
flag, then asks whether to enable it, disable it or skip it. A trait with a
[prelude](preludes.md) is shown with the prelude in full and is checked against
only after you enable it, since a prelude has an agent act on the definition.
After each trait you enable, the agent fixes or dismisses what it flags before
the next.

Name the directory the first time. Traits looks for acquired traits only in the
places `traits-lock.json` already has rulings for, so a submodule or package you
have just added is not noticed by `traits check`, `traits acquired status` or a
frozen check until its first ruling.

The CLI does not review. `traits acquired status <directory>` lists the traits
of a place and where each stands, and `traits acquired enable <trait>` or
`disable <trait>` rules on one you name, without comparing or checking it first.

Each ruling, to enable or to disable, is saved in `traits-lock.json`, beside
`traits.json`, with a digest of the definition it was given on:

```json
{
  "node_modules/some-library/traits": {
    "close-handles": "y:3f1c…",
    "tabs-over-spaces": "n:9b02…"
  }
}
```

Rulings are grouped by the directory the trait files lie in, with `.` for the
root of the project, and each file is named without its `.md`. Each value is `y`
for an enabled trait or `n` for a disabled one, then the digest. Traits creates
the file with the first ruling and sorts it each time it saves one. Changing a
`y` to an `n` by hand, or back, is the same as running `traits acquired disable`
or `enable`.

Commit it, so everyone who works on the project and CI check against the same
traits. Within those places the usual rules decide what a trait is: Markdown
directly inside a directory whose name ends in `traits`. See
[where trait files live](filters-and-placement.md#where-trait-files-live).

Enabling adds traits and nothing else. The files beside them are never checked,
so a package's source is not judged against your traits, and acquired trait
files are not judged by your [metatraits](metatraits.md). `disable` in
`traits.json` wins over a ruling.

### The states of an acquired trait

An acquired trait is one in a place Git does not list for the project. The
project records its ruling on each in `traits-lock.json`. At any time an
acquired trait is in one of four states:

| State      | Meaning                                                                                                                                   | Checked against |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Enabled    | Reviewed and accepted. It is in `traits-lock.json` with `y` and its digest.                                                               | Yes             |
| Disabled   | Reviewed and turned down. It is in `traits-lock.json` with `n` and its digest, so it is not asked about again.                            | No              |
| Pending    | It has no ruling, or its definition has changed since the ruling. Nothing is saved for this state: it is worked out by comparing digests. | No              |
| Unreadable | It has a ruling, but the file no longer parses as a trait, or is missing along with the place it came from.                               | No              |

A ruling settles a pending trait, and `traits check --frozen` passes only when
none is pending or unreadable.

A ruling on a trait that is gone no longer applies, and neither does one on a
file that has become one of the project's own. A check warns about them, and the
next review in your agent drops them from `traits-lock.json`; you can also
delete their entries by hand. A missing trait counts as gone only when the place
it came from is still there: its submodule has content, or its package is
installed. Until then, as in a clone that has not fetched its submodules, the
trait is unreadable and its ruling is kept.

## When acquired traits change

When an upgrade adds a trait or changes one, its digest no longer matches a
ruling. A new trait is not checked against, a changed one stops being checked
against, and a changed one you disabled comes up again. `traits check` warns
that traits await review, and asking your agent to review acquired traits goes
through them. No directory is needed then: the submodule or package of every
reviewed trait is always looked in, so a trait added anywhere in it is found.

To change one ruling later, run `traits acquired disable <trait>` or
`traits acquired enable <trait>`, or ask your agent to.

In CI, run `traits check --frozen`, which fails when an acquired trait awaits
review or cannot be read, or when `traits-lock.json` still holds a ruling that
no longer applies. No check changes `traits-lock.json`. An upgrade then has to
carry its rulings, the way a lockfile carries an install. Without `--frozen`
those traits are left out with a warning and the check goes on with the rest, so
a run can pass while checking against fewer traits than `traits-lock.json`
enables. The [GitHub Action](github-action.md#acquired-traits) runs frozen
unless you turn that off.

`traits acquired status` lists the enabled, disabled and pending traits, and
`traits list traits` shows every trait file Traits checks against, acquired ones
included.

## Traits published with a library

A library's authors know how it should be used. Publishing that knowledge as
traits lets every project that depends on the library have its code checked
against it, and the traits are versioned with the code they describe. When an
API changes, the trait about it changes in the same release.

To publish traits with a package:

1. Put them in a collection in the package, such as `traits/`.
2. Make sure the collection is published. In `package.json`, a `files` list must
   include it, such as `"traits/**/*.md"`.
3. Tell users to ask their agent to acquire them, naming the package's directory
   in `node_modules`.

To use them, install the package and ask your agent to acquire the traits in
`node_modules/some-library`.

Rulings are keyed by the path through `node_modules`, which stays the same
across versions, so an upgrade asks only about the traits it added or changed.
The traits of a package's own dependencies, under a nested `node_modules`, are
not looked for unless you name that directory.

## Traits shared as a repository

A team's practices usually hold across its projects. Keep them in a repository
of their own, with the traits in a collection:

```
team-practices/
├── README.md
└── traits/
    ├── direct-callbacks.md
    └── named-errors.md
```

Add it to each project as a submodule, then ask your agent to acquire the traits
in `shared`:

```sh
git submodule add https://github.com/acme/team-practices shared
```

The project records the exact commit of the shared repository, so its traits
change only when someone updates the submodule and commits that. Until a clone
has fetched the submodule, with `git clone --recurse-submodules` or
`git submodule update --init`, its enabled traits cannot be read: `traits check`
warns about them, and fails with `--frozen`. In CI, have the checkout step fetch
submodules too; see [the GitHub Action](github-action.md#acquired-traits).

### Committing rulings on a submodule's traits

A ruling in `traits-lock.json` is on the definition a trait file holds in your
working tree. The project records two things about a submodule: the commit it
has checked out, and your rulings on that commit's traits. A fresh clone gets
your rulings only if it can also fetch that commit. If an edit is not committed
in the submodule, the project does not record the commit, or the commit is not
one the submodule's repository keeps, CI sees an older definition or none at
all, and reports the trait as awaiting review or unreadable.

`traits acquired verify` catches this before the commit. It compares the rulings
staged in `traits-lock.json` with those of the last commit, and for each
submodule whose rulings changed it fails when:

- the submodule has uncommitted changes;
- the commit checked out in the submodule is not the one staged for it; or
- that commit is not on the default branch of the submodule's remote.

It names the submodule and the command to run. Submodules whose rulings did not
change are not looked at, and neither are those that are not checked out.

The check is only on what you commit. Whatever branch a submodule is on, you can
still review its traits and check against them.

#### Why the default branch

A commit on any pushed branch can be fetched today, but only the default branch
is sure to keep it. The usual way to lose one is a pull request: you push a
branch of the shared repository, rule on its traits and commit your project,
then the pull request is merged by squashing and its branch deleted. The commit
your project recorded is on no branch any more, so a fresh clone cannot fetch
it.

The commit has to be reachable from the default branch, not be its latest. A
submodule pinned to an older commit of the default branch passes, and so does a
detached checkout of one.

When the check fails for this reason:

1. merge the change into the default branch of the shared repository;
2. check out the merged commit in the submodule, for example with
   `git -C <submodule> fetch` and `git -C <submodule> checkout origin/main`;
3. run `git add <submodule>`, then commit.

Your rulings stay valid across the merge. They are on the wording of each trait,
which a squash does not change.

The check reads only local Git state, so a commit counts as merged as of your
last fetch. Which branch is the default is also read locally, as
`refs/remotes/origin/HEAD`, which a clone sets. Where it is missing, a commit on
any of the remote's branches passes. To set it, run
`git -C <submodule> remote set-head origin --auto`.

#### Running it before each commit

Run it from a pre-commit hook. In `.git/hooks/pre-commit`, made executable:

```sh
#!/bin/sh
npx traits acquired verify
```

With [Husky](https://typicode.github.io/husky/), put the same command in
`.husky/pre-commit`. With [Lefthook](https://lefthook.dev), add it to
`lefthook.yml`:

```yaml
pre-commit:
  commands:
    traits-acquired:
      run: npx traits acquired verify
```

### Moving your own traits into a shared repository

Traits you already check against can move to a shared repository without
starting over. Saved decisions and dismissals are keyed by a trait's subject,
assertion, purpose and body, not by its path, so a trait that arrives through a
submodule with the same wording reuses everything saved for it.

1. Put the trait files in a collection of the shared repository and push it.
2. Remove them from the project and add the repository as a submodule.
3. Ask your agent to acquire the traits in the submodule's directory, or run
   `traits acquired enable` on each, and commit `traits-lock.json`,
   `.gitmodules` and the submodule.
4. If a [metatrait](metatraits.md) of yours names the old directory, such as one
   about where traits belong, update it.

## Writing traits to be shared

- **Scope with `content`, not `path`.** A trait's `path` globs are relative to
  the root of the repository that uses the trait, whose layout you cannot know.
  A `content` expression, such as one matching an import of your library, works
  in any project. See
  [filters](filters-and-placement.md#which-files-a-trait-applies-to).
- **Keep each trait self-contained.** It is read without the rest of your
  repository, so put the examples it needs in its body.
- **Treat a change of wording as a release.** Any edit to a trait makes every
  project that updates review it again, and editing its subject, assertion,
  purpose or body makes them decide it again for each file it applies to.

## Changing an acquired trait

Change an acquired trait where it comes from: in the library's repository or the
shared one. An edit inside `node_modules` is lost on the next install, and an
edit inside a submodule belongs to that repository and has to be committed and
pushed there. For a practice that should differ in one project, disable the
acquired trait and write your own.

When an agent proposes a trait in a submodule, or a change to one you have
enabled there, approving the proposal is the review: the trait is saved and
enabled in `traits.json` with its new digest, and one that is removed loses its
entry. Proposals in other ignored directories, such as `node_modules`, are
refused.
