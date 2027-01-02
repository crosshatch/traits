---
title: Sharpening traits
description: Turn uncertain findings into clearer subjects and assertions.
section: Checking
order: 4
---

# Sharpening traits

An uncertain finding means the decision model could not tell whether a trait
applies, or whether it holds. The code is not the problem; the wording is. Each
one is evidence for sharpening the trait, and this is how traits get better as
they are used.

Uncertain findings never trigger edits to code, never get finding IDs and never
change the exit code. See [uncertain findings](results.md#uncertain-findings)
for how they are reported.

## What to change

The reason says which field to look at.

- **`applicability`**: the model was unsure the subject was present. Read the
  source and ask whether it is the kind of thing the trait governs. Name the
  subject more concretely, or narrow `path` or `content` so the trait stops
  reaching files it was never meant for.
- **`conformance`**: the subject applies, but the model was unsure the assertion
  holds. Look for an ambiguity in the assertion, such as an unstated exception
  or a judgment word like "clear" or "appropriate", and state it precisely.

A refinement keeps the trait's purpose, scope and requirements. A clearer trait
can turn an uncertain finding into a suspicion, which is the right outcome when
the code does violate it. Never weaken a trait, or tailor it to pass one file.

Sharper wording does not help when the answer lies in another file, such as
whether anything imports an export. The decision model sees one segment at a
time. Check such a finding yourself, and replace the trait with a
[lint rule](writing-traits.md#prefer-a-lint-rule-when-one-would-do) or another
tool that reads the whole project.

## How to change it

`check` reports uncertain findings grouped by trait in `report.uncertain`, with
each trait's wording and every uncertain segment. Your agent, connected to the
[Traits MCP server](mcp.md), proposes a revision with a concrete example, which
you approve like any other change; see [approving traits](adopting.md).

The CLI shows the same findings, and `traits check --verbose` adds each trait's
subject and assertion, but it never revises a trait. Ask your agent to sharpen
the traits a check was unsure about, or edit the trait file yourself.
