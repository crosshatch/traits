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
check against.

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

It goes through the traits one at a time. For each it shows you the definition,
the traits you already check against that it duplicates, contradicts or
overlaps, and the files it would flag, then asks whether to enable it, disable
it or skip it. After each trait you enable, the agent fixes or dismisses what it
flags before the next.

Name the directory the first time. Traits looks for acquired traits only in the
places that already have rulings, so a submodule or package you have just added
is not noticed until its first ruling.

The CLI does not review. `traits acquired status <directory>` lists the traits
of a place and where each stands, and `traits acquired enable <trait>` or
`disable <trait>` rules on one you name, without comparing or checking it first.

Each ruling is saved in `traits-lock.json`, beside `traits.json`, with a digest
of the definition it was given on, `y` for enabled and `n` for disabled:

```json
{
  "node_modules/some-library/traits": {
    "close-handles": "y:3f1c…",
    "tabs-over-spaces": "n:9b02…"
  }
}
```

Commit it, so everyone who works on the project and CI check against the same
traits.

Enabling adds traits and nothing else. The files beside them are never checked,
so a package's source is not judged against your traits, and acquired trait
files are not judged by your [metatraits](metatraits.md). `disable` in
`traits.json` wins over a ruling.

### The states of an acquired trait

| State      | Meaning                                                                                                     | Checked against |
| ---------- | ----------------------------------------------------------------------------------------------------------- | --------------- |
| Enabled    | Reviewed and accepted.                                                                                      | Yes             |
| Disabled   | Reviewed and turned down, so it is not asked about again.                                                   | No              |
| Pending    | It has no ruling, or its definition has changed since the ruling.                                           | No              |
| Unreadable | It has a ruling, but the file no longer parses as a trait, or is missing along with the place it came from. | No              |

A ruling on a trait that is gone no longer applies, and neither does one on a
file that has become one of the project's own. A check warns about them, and the
next review in your agent drops them from `traits-lock.json`; you can also
delete their entries by hand.

## When acquired traits change

When an upgrade adds a trait or changes one, its digest no longer matches a
ruling. A new trait is not checked against, a changed one stops being checked
against, and a changed one you disabled comes up again. `traits check` warns
that traits await review, and asking your agent to review acquired traits goes
through them.

To change one ruling later, run `traits acquired disable <trait>` or
`traits acquired enable <trait>`, or ask your agent to.

In CI, run `traits check --frozen`, which fails when an acquired trait is
pending or unreadable, or when `traits-lock.json` still holds a ruling that no
longer applies. An upgrade then has to carry its rulings, the way a lockfile
carries an install. Without `--frozen` those traits are left out with a warning,
so a run can pass while checking against fewer traits than `traits-lock.json`
enables. The [GitHub Action](github-action.md#acquired-traits) runs frozen
unless you turn that off.

## Traits published with a library

A library's authors know how it should be used. Publishing that knowledge as
traits lets every project that depends on the library have its code checked
against it, and the traits are versioned with the code they describe.

To publish traits with a package:

1. Put them in a collection in the package, such as `traits/`.
2. Make sure the collection is published. In `package.json`, a `files` list must
   include it, such as `"traits/**/*.trait"`.
3. Tell users to ask their agent to acquire them, naming the package's directory
   in `node_modules`.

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
    ├── direct-callbacks.trait
    └── named-errors.trait
```

Add it to each project as a submodule, then ask your agent to acquire the traits
in `shared`:

```sh
git submodule add https://github.com/acme/team-practices shared
```

The project records the exact commit of the shared repository, so its traits
change only when someone updates the submodule and commits that. Until a clone
has fetched the submodule, its enabled traits cannot be read: `traits check`
warns about them, and fails with `--frozen`. In CI, have the checkout step fetch
submodules too; see [the GitHub Action](github-action.md#acquired-traits).

### Committing rulings on a submodule's traits

A fresh clone gets your rulings only if it can also fetch the submodule commit
they were given on. If an edit is not committed in the submodule, the project
does not record the commit, or the commit was never pushed, CI sees an older
definition or none at all, and reports the trait as pending or unreadable.

`traits acquired verify` catches this before the commit. For each submodule
whose staged rulings changed, it fails when:

- the submodule has uncommitted changes;
- the commit checked out in the submodule is not the one staged for it; or
- that commit is on none of the submodule's remote branches.

It reads only local Git state, so a commit counts as pushed as of your last
fetch or push. Run it from a pre-commit hook, such as `.git/hooks/pre-commit` or
the equivalent in [Husky](https://typicode.github.io/husky/) or
[Lefthook](https://lefthook.dev):

```sh
#!/bin/sh
npx traits acquired verify
```

### Moving your own traits into a shared repository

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
enabled in `traits-lock.json` with its new digest. Traits saves the file and
leaves Git alone, so commit and push the change in the submodule, run
`git add <submodule>` in your project and commit that. Proposals in other
ignored directories, such as `node_modules`, are refused before you are asked.
