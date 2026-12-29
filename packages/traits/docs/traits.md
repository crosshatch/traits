---
title: What is a trait?
description: The fields of a trait, and what the decision model reads.
section: Writing traits
order: 1
---

# What is a trait?

A trait is one practice your project keeps, written down where your agent and
the decision model can both read it. It lives in a Markdown file whose YAML
frontmatter holds its definition, such as `std.traits/direct-callbacks.md`:

```markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: >
  Pass compatible functions directly instead of wrapping them in forwarding
  arrows.
purpose: Expose callback behavior without redundant wrappers.
---
```

::TraitSpecimen

## The fields

| Field       | Required | Meaning                                                                                               |
| ----------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `name`      | yes      | A descriptive kebab-case name starting with a letter, up to 200 characters.                           |
| `purpose`   | yes      | What the trait aims to achieve or protect, and why that matters.                                      |
| `subject`   | no       | The kind of artifact, action, relationship or situation to identify and assess.                       |
| `assertion` | no       | What must hold of each subject. A trait without one only guides and produces no assessment.           |
| `path`      | no       | One glob or a list of globs, relative to the repository root, for the files the trait applies to.     |
| `content`   | no       | One regular expression or a list; the trait applies only to files whose text matches one of them.     |
| `prelude`   | no       | Instructions for an agent to gather context before the trait is checked. See [preludes](preludes.md). |

Fields other than these are rejected. [The trait format](trait-format.md) gives
the exact rules for each.

## Subject and assertion

A check asks two questions of each excerpt of a file. Is the `subject` present?
If it is, does the `assertion` hold of it? Keeping them apart lets the decision
model say a trait does not apply instead of forcing a verdict, so an excerpt
with no callbacks passes `direct-callbacks` without being judged.

The assertion is authoritative. Write it as what must be true, not as advice:
"Pass compatible functions directly" can be checked, "Prefer passing functions
directly where it reads better" cannot.

## Purpose

The `purpose` says why the practice matters. The decision model reads it to
understand the assertion, but it adds no obligations: code that meets the
assertion conforms even when it serves the purpose poorly. Your agent reads the
purpose too, which is how it decides what a trait is for when it proposes a
change.

## The body

Any Markdown after the frontmatter is the trait's body. The decision model reads
it with the definition, so it is the place for examples, such as a diff of the
change the trait asks for.

````markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: Pass compatible functions directly.
purpose: Expose callback behavior without redundant wrappers.
---

```diff
- items.map((item) => format(item))
+ items.map(format)
```
````

## What the decision model reads

The decision model reads the `subject`, `assertion`, `purpose` and body, along
with the trait file's path, and nothing else. The `name` is for people and
tools, and `path` and `content` decide which files are checked at all. That is
also what a saved decision is keyed by: editing the name or the filters keeps
every saved decision, while editing the subject, assertion, purpose or body, or
moving or renaming the file, asks the model again. See
[how checks work](how-checks-work.md#saved-decisions).

## Traits that only guide

A trait without an `assertion` is never checked against files. It still records
a convention: [reflection](reflect.md) and [tension](tensions.md) comparisons
include it, so your agent finds it when feedback touches the practice. Use one
for practices that need judgment no excerpt can settle.

## Next

- [Filters and placement](filters-and-placement.md) covers which files a trait
  applies to and where its file lives.
- [Writing good traits](writing-traits.md) covers wording that checks reliably.
