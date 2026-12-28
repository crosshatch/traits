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

## Through MCP

`check` reports uncertain findings grouped by trait in `report.uncertain`, with
each trait's wording and every uncertain segment. Your agent proposes a revision
with a concrete example, which you approve like any other change; see
[approving traits](adopting.md).

## With the CLI

```sh
traits check --fix-uncertain
```

When a check has uncertain findings, `--fix-uncertain` runs the
[configured agent](configuration.md#agent) with read access on the examples,
grouped by trait. The agent may revise only the subject of a trait with
uncertain applicability and only the assertion of one with uncertain
conformance, each with a reason, and returns its proposals as a JSON array on
stdout:

```json
[
  {
    "trait": "traits/direct-callbacks.md",
    "subject": "Callbacks passed as arguments to calls.",
    "reason": "Method references were read as callbacks."
  }
]
```

An empty array leaves everything unchanged. Traits validates each proposal,
writes the revised traits, records them in [the journal](cli.md#traits-journal)
when it is on, and checks again with the remaining allowance. The summary counts
the uncertain findings resolved, the suspicions among them and the unverified
ones.

Combine it with `--fix-violations` to fix code first, then refine traits against
the verified results. `--loop` repeats both; see
[repeating fixes](fixing.md#repeating-fixes).

Because the CLI applies refinements without asking, review the changed traits
before committing them, as you would the agent's code edits.
