---
title: Sharing traits
description: Publish traits with a library, or share them across projects.
section: Writing traits
order: 7
---

# Sharing traits

A trait is a Markdown file, so traits are shared the way files are: in a Git
repository or inside a package. Traits has no registry of its own. A project
brings shared traits in with the tools it already uses, then names where they
are in the `whitelist` of [traits.json](configuration.md).

There are two common shapes:

- **A library ships traits with its code.** The traits say how to use the
  library, they are published in the same package, and a project gets the traits
  that match the version it installed.
- **A team or organization keeps traits in a repository.** Each project adds
  that repository as a Git submodule, and every project checks against the same
  practices.

## How shared traits are found

On its own, Traits looks for trait files only among the files Git tracks or
would track. That leaves out ignored directories, such as `node_modules`, and
submodules. `whitelist` adds trait files from those places:

```json
{
  "whitelist": ["node_modules/some-library", "shared"]
}
```

Each entry is a glob relative to the repository root, and a directory stands for
everything under it. Within those places the usual rules decide what a trait is:
Markdown directly inside a directory whose name ends in `traits`, and files
named `*.trait.md`. See
[where trait files live](scope.md#where-trait-files-live).

Whitelisting adds traits and nothing else. The files beside them are never
checked, so a package's source is not judged against your traits, and shared
trait files are not judged by your [metatraits](metatraits.md). `exclude` wins
over `whitelist`, which is how to leave out one shared trait you disagree with:

```json
{
  "whitelist": ["shared"],
  "exclude": ["shared/traits/tabs-over-spaces.md"]
}
```

`traits list traits` shows every trait file Traits found, shared ones included.

## Traits published with a library

A library's authors know how it should be used. Publishing that knowledge as
traits lets every project that depends on the library have its code checked
against it, and the traits are versioned with the code they describe. When an
API changes, the trait about it changes in the same release.

To publish traits with a package:

1. Put them in a collection in the package, such as `traits/`.
2. Make sure the collection is published. In `package.json`, a `files` list must
   include it, such as `"traits/**/*.md"`.
3. Tell users to add the package to their `whitelist`.

To use them, install the package and whitelist it:

```json
{
  "whitelist": ["node_modules/some-library"]
}
```

Traits itself ships its standard traits this way, in `std.traits/` of the
`traits` package.

Where a package manager links packages into `node_modules` instead of copying
them, as pnpm does, whitelist the directory the link points to. A link is
followed only to a place that is itself whitelisted.

```json
{
  "whitelist": ["node_modules/.pnpm/some-library@*/node_modules/some-library"]
}
```

That path contains the version, and a saved decision is keyed by the trait's
path, so each upgrade of the package decides its traits again for every file
they apply to.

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

Add it to each project as a submodule and whitelist it:

```sh
git submodule add https://github.com/acme/team-practices shared
```

```json
{
  "whitelist": ["shared"]
}
```

The project records the exact commit of the shared repository, so its traits
change only when someone updates the submodule and commits that. Until a clone
has fetched the submodule, with `git clone --recurse-submodules` or
`git submodule update --init`, its traits are not found. In CI, have the
checkout step fetch submodules too.

## Writing traits to be shared

- **Scope with `content`, not `path`.** A trait's `path` globs are relative to
  the root of the repository that uses the trait, whose layout you cannot know.
  A `content` expression, such as one matching an import of your library, works
  in any project. See [scope](scope.md#which-files-a-trait-applies-to).
- **Keep each trait self-contained.** It is read without the rest of your
  repository, so put the examples it needs in its body.
- **Treat a change of wording as a release.** Editing a trait's subject,
  assertion, purpose or body makes every project that updates decide it again
  for each file it applies to.

## Changing a shared trait

Change a shared trait where it comes from: in the library's repository or the
shared one. An edit inside `node_modules` is lost on the next install, and an
edit inside a submodule belongs to that repository and has to be committed and
pushed there. For a practice that should differ in one project, exclude the
shared trait and write your own.
