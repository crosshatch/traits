---
title: Sharing traits
description: Publish traits with a library, or share them across projects.
section: Writing traits
order: 7
---

# Sharing traits

A trait is a Markdown file, so traits are shared the way files are: in a Git
repository or inside a package. Traits has no registry of its own. A project
brings shared traits in with the tools it already uses, then decides which of
them to check against with `traits inheritance`.

There are two common shapes:

- **A library ships traits with its code.** The traits say how to use the
  library, they are published in the same package, and a project gets the traits
  that match the version it installed.
- **A team or organization keeps traits in a repository.** Each project adds
  that repository as a Git submodule, and every project checks against the same
  practices.

## How shared traits are enabled

On its own, Traits looks for trait files only among the files Git tracks or
would track. That leaves out ignored directories, such as `node_modules`, and
submodules. A trait in one of those places is checked against only once the
project enables it. A trait is an instruction to the model and to your agent, so
installing a package or updating a submodule never changes what is enforced
until someone has reviewed it.

Review the traits of a place by naming its directory:

```sh
traits inheritance review node_modules/some-library
```

The review goes through the traits one at a time. For each it shows the
definition, the traits you already check against that it duplicates, contradicts
or overlaps, and the files it would flag, then asks whether to enable it,
disable it or skip it. A trait with a [prelude](preludes.md) is shown with the
prelude in full and is checked against only after you enable it, since a prelude
has an agent act on the definition. In an agent, ask it to inherit traits from
the directory and it walks you through the same rounds with the
[`inherit`](mcp-tools.md#inherit) tool, fixing what each enabled trait flags
before the next.

Name the directory the first time. Traits looks for shared traits only in the
places `traits.json` already has rulings for, so a submodule or package you have
just added is not noticed by `traits check`, `traits inheritance status` or a
frozen check until its first review.

To take a whole collection at once, add `--unattended`:

```sh
traits inheritance review shared --unattended
```

It enables every trait and disables the ones that duplicate a trait you already
check against. It stops at a trait that contradicts one of yours, which needs
your ruling, and when a check cannot be finished. Suspicions against the traits
it enabled do not stop it: it names those traits when it ends and exits with
`1`. Run `traits check --trait` on each to see them, and have your agent settle
them through the [MCP server](fixing.md#through-mcp).

Each ruling, to enable or to disable, is saved in `traits.json` with a digest of
the definition it was given on:

```json
{
  "inheritance": {
    "node_modules/some-library/traits": {
      "close-handles": "y:3f1c…",
      "tabs-over-spaces": "n:9b02…"
    }
  }
}
```

Rulings are grouped by the directory the trait files lie in, with `.` for the
root of the project, and each file is named without its `.md`. Each value is `y`
for an enabled trait or `n` for a disabled one, then the digest. Traits writes
`inheritance` as the last key of the file and leaves the order of the others as
it found it. Changing a `y` to an `n` by hand, or back, is the same as running
`traits inheritance disable` or `enable`.

Commit it, so everyone who works on the project and CI check against the same
traits. Within those places the usual rules decide what a trait is: Markdown
directly inside a directory whose name ends in `traits`. See
[where trait files live](filters-and-placement.md#where-trait-files-live).

Enabling adds traits and nothing else. The files beside them are never checked,
so a package's source is not judged against your traits, and shared trait files
are not judged by your [metatraits](metatraits.md). `disable` in `traits.json`
wins over `inheritance`.

### The states of a shared trait

A shared trait is one in a place Git does not list for the project. Inheritance
is how the project records its ruling on each, under `inheritance` in
`traits.json`. At any time a shared trait is in one of four states:

| State      | Meaning                                                                                                                                   | Checked against |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Enabled    | Reviewed and accepted. It is under `inheritance` with `y` and its digest.                                                                 | Yes             |
| Disabled   | Reviewed and turned down. It is under `inheritance` with `n` and its digest, so it is not asked about again.                              | No              |
| Pending    | It has no ruling, or its definition has changed since the ruling. Nothing is saved for this state: it is worked out by comparing digests. | No              |
| Unreadable | It has a ruling, but the file no longer parses as a trait, or is missing along with the place it came from.                               | No              |

A review settles pending traits, and `traits check --frozen` passes only when
none is pending or unreadable.

A ruling on a trait that is gone no longer applies, and neither does one on a
file that has become one of the project's own. A check warns about them, and the
next review drops them from `traits.json`, in the CLI or in your agent. A
missing trait counts as gone only when the place it came from is still there:
its submodule has content, or its package is installed. Until then, as in a
clone that has not fetched its submodules, the trait is unreadable and its
ruling is kept.

## When shared traits change

When an upgrade adds a trait or changes one, its digest no longer matches a
ruling. A new trait is not checked against, a changed one stops being checked
against, and a changed one you disabled comes up again. `traits check` warns
that traits await review, and `traits inheritance review` goes through them. No
directory is needed then: the submodule or package of every reviewed trait is
always looked in, so a trait added anywhere in it is found.

To change one ruling later, run `traits inheritance disable <trait>` or
`traits inheritance enable <trait>`, or ask your agent to.

In CI, run `traits check --frozen`, which fails when a shared trait awaits
review or cannot be read, or when `traits.json` still holds a ruling that no
longer applies. No check changes `traits.json`. An upgrade then has to carry its
rulings, the way a lockfile carries an install. Without `--frozen` those traits
are left out with a warning and the check goes on with the rest, so a run can
pass while checking against fewer traits than `traits.json` enables. The
[GitHub Action](github-action.md#shared-traits) runs frozen unless you turn that
off.

`traits inheritance status` lists the enabled, disabled and pending traits, and
`traits list traits` shows every trait file Traits checks against, shared ones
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
3. Tell users to review them with `traits inheritance review`.

To use them, install the package and review its traits:

```sh
traits inheritance review node_modules/some-library
```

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

Add it to each project as a submodule and review its traits:

```sh
git submodule add https://github.com/acme/team-practices shared
traits inheritance review shared
```

The project records the exact commit of the shared repository, so its traits
change only when someone updates the submodule and commits that. Until a clone
has fetched the submodule, with `git clone --recurse-submodules` or
`git submodule update --init`, its enabled traits cannot be read: `traits check`
warns about them, and fails with `--frozen`. In CI, have the checkout step fetch
submodules too; see [the GitHub Action](github-action.md#shared-traits).

### Committing rulings on a submodule's traits

A ruling in `traits.json` is on the definition a trait file holds in your
working tree. When you edit a trait inside the submodule and rule on it, a fresh
clone gets your ruling only if it also gets that edit. If the edit is not
committed in the submodule, the project does not record that commit, or the
commit was never pushed, CI sees an older definition and reports the trait as
awaiting review.

`traits inheritance verify` catches this before the commit. It compares the
rulings staged in `traits.json` with those of the last commit, and for each
submodule whose rulings changed it fails when:

- the submodule has uncommitted changes;
- the commit checked out in the submodule is not the one staged for it; or
- that commit is on none of the submodule's remote branches.

It names the submodule and the command to run. It reads only local Git state, so
a commit counts as pushed as of your last fetch or push.

Run it from a pre-commit hook. In `.git/hooks/pre-commit`, made executable:

```sh
#!/bin/sh
npx traits inheritance verify
```

With [Husky](https://typicode.github.io/husky/), put the same command in
`.husky/pre-commit`. With [Lefthook](https://lefthook.dev), add it to
`lefthook.yml`:

```yaml
pre-commit:
  commands:
    traits-inheritance:
      run: npx traits inheritance verify
```

### Moving your own traits into a shared repository

Traits you already check against can move to a shared repository without
starting over. Saved decisions and dismissals are keyed by a trait's subject,
assertion, purpose and body, not by its path, so a trait that arrives through a
submodule with the same wording reuses everything saved for it.

1. Put the trait files in a collection of the shared repository and push it.
2. Remove them from the project and add the repository as a submodule.
3. Run `traits inheritance review <directory> --unattended` and commit
   `traits.json`, `.gitmodules` and the submodule.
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

## Changing a shared trait

Change a shared trait where it comes from: in the library's repository or the
shared one. An edit inside `node_modules` is lost on the next install, and an
edit inside a submodule belongs to that repository and has to be committed and
pushed there. For a practice that should differ in one project, disable the
shared trait and write your own.

When an agent proposes a trait in a submodule, or a change to one you have
enabled there, approving the proposal is the review: the trait is saved and
enabled in `traits.json` with its new digest, and one that is removed loses its
entry. Proposals in other ignored directories, such as `node_modules`, are
refused.
