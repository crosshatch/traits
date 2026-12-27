---
title: Metatraits
description: Traits that check other traits, such as how examples are written.
section: Writing traits
order: 5
---

# Metatraits

A **metatrait** is a trait whose `path` filter matches trait files, so it checks
trait definitions instead of code. Trait files are checked like any other file,
so a metatrait applies to every trait you have, and a trait is checked again
whenever its file changes.

Use metatraits for conventions about how traits are written: how examples
compare code, how much prose a trait carries, or where a trait belongs. The
patterns below cover the standard discovery locations, Markdown directly inside
a directory whose name ends in `traits` and files named `*.trait.md`.

```markdown
---
name: concise-comparisons
path:
  - "**/*traits/*.md"
  - "**/*.trait.md"
subject: Trait examples that contrast two versions of code.
assertion:
  Show each comparison in one fenced diff with minimal unchanged context.
purpose: Keep the change visible without repeating surrounding code.
---
```

A suspicion from a metatrait is reported against the trait file it was found in.
Through MCP, your agent fixes it by proposing a revision of that trait for your
approval and applying it with `evolve`; see [approving traits](adopting.md).

Metatraits are checked against traits, while [tensions](tensions.md) compare
traits with each other. A metatrait says how every trait should be written; a
tension says two particular traits disagree or repeat each other.
