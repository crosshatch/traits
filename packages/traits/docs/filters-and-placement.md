---
title: Filters and placement
description: Which files a trait applies to, and where trait files live.
section: Writing traits
order: 2
---

# Filters and placement

Two separate questions decide how a trait fits into a project: which files it is
checked against, and where its own file lives. Placement never changes which
files a trait applies to. A trait in `packages/core/traits/` applies to the
whole repository unless its `path` says otherwise.

## Which files a trait applies to

Traits starts from the files Git tracks or would track, outside submodules, and
narrows them in three steps.

1. `include` in [traits.json](configuration.md) narrows the project's check
   targets, and `exclude` removes files and directories. `exclude` wins over
   `include`. Neither changes which traits apply.
2. A trait's `path` globs, relative to the repository root, narrow the files it
   is checked against. Without `path`, it applies to every check target.
3. A trait's `content` regular expressions skip files whose text matches none of
   them, before the decision model is asked anything.

```yaml
path:
  - "packages/*/src/**/*.ts"
  - "apps/web/src/"
content: "\\bEffect\\.gen\\b"
```

A file matches when it matches any one of the globs, and a glob ending in `/`
matches everything under that directory. A file matches `content` when any one
of the expressions matches anywhere in its text. Neither has a negation; use
`exclude` for files no trait should see. [The trait format](trait-format.md)
gives the syntax of both.

Filters cost nothing to apply, so narrow filters are the cheapest way to keep a
trait from being asked about files it can never apply to. The `subject` still
decides, excerpt by excerpt, whether the trait applies within a matching file.

`traits list files` shows the check targets, and `traits list traits` the trait
files that apply, followed by those `disable` turns off. Neither needs
credentials or a database.

### Oversized files

A file that holds more than 128 KiB is not checked, so that a lockfile or a
generated artifact nobody meant to check cannot spend the allowance. The file is
not read, and each check names it in a warning until `traits.json` settles it
one way or the other:

- add it to `oversized` to check all of it, whatever its size
- add it to `exclude` to leave it out

```json
{
  "oversized": ["docs/reference.md"],
  "exclude": ["pnpm-lock.yaml"]
}
```

Naming an oversized file in a narrowed check does not check it. Only `oversized`
does. The warning does not fail the check.

## Where trait files live

Traits finds trait files as Markdown directly inside a directory whose name ends
in `traits`, such as `traits/`, `std.traits/` or `packages/core/api.traits/`. A
directory like this is a **collection**.

Discovery looks among the files Git tracks or would track, so ignored files and
submodules are left out. A trait file in one of those places, such as a
collection in a shared submodule, is checked against once it is enabled with
`traits acquired`, without becoming a check target; see
[sharing traits](sharing.md). Neither `include` nor `exclude` affects discovery.

Trait files are themselves checked like any other file, which is what lets
[metatraits](metatraits.md) govern them.

## Turning a trait off

`disable` in [traits.json](configuration.md) lists globs over trait files, and
directories of them, that are not applied.

```json
{
  "disable": ["project.traits/experimental-*.md", "std.traits/some-trait.md"]
}
```

It works the same on the project's own traits and on acquired ones, where it
wins over the rulings in `traits-lock.json`. Use it too for a Markdown file in a
collection that is not a trait. A disabled file is still a check target unless
`exclude` covers it, so [metatraits](metatraits.md) keep judging a trait that is
switched off. A pattern that matches no trait file is reported as a warning.

## Choosing a collection

Put a trait where the people who own the practice will find it.

- A collection at the root, such as `traits/`, for practices that hold across
  the repository.
- A collection beside a package, such as `packages/api/traits/`, for practices
  that belong to that package. Pair it with a `path` filter if it should apply
  only there.
- A named collection, such as `style.traits/` or `security.traits/`, to group
  traits by concern.
- A collection next to the code, such as `packages/core/api.traits/`, for traits
  about one module.

When your agent proposes a new trait it names a directory, chosen from the
collections that already exist and the repository's ownership conventions, and
you approve the placement with the trait. Only an approved change creates a
directory. Moving a trait later asks the model again about every file it applies
to and ends its dismissals, because the decision model reads the trait file's
path and a saved decision is keyed by it. See [approving traits](adopting.md).
