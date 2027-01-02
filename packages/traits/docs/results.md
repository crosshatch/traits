---
title: Reading results
description: What a check reports, in the terminal and through MCP.
section: Checking
order: 2
---

# Reading results

A check reports what needs attention: suspicions, contradicting traits,
unfinished checks and uncertain findings, along with the dismissals that still
apply. Everything that passed is counted but not listed.

## In the terminal

`traits check` lists findings by file, in source order:

```text
  file.ts
    dismissed  2:5–3:1    traits/example.trait
    suspicion  12:1–14:8  traits/prefer-constants.trait

  other.ts
    suspicion  4:1–4:8  traits/example.trait
```

Use `traits check --verbose` to see every assessed segment, including conforming
segments and those the subject does not apply to, with the scores, the cutoffs
and each dismissal reason. A dismissal stays listed while it applies, and counts
as a pass.

## Through MCP

The `check` tool's response is compact by default: suspicions with the guidance
of each trait they violate, unfinished checks, contradicting traits and
uncertain findings. With `verbose`, it includes every assessed segment.

Each finding gives the path, the trait, an optional source range, the scores and
a verdict. A suspicion also has an ID, which [`dismiss`](fixing.md#through-mcp)
takes. Every `check` call issues new IDs.

`inspect` reads the latest successful check of the session again, without asking
the model or issuing new IDs, narrowed by file, trait or source range. It does
not read files again, so the agent calls `check` after changes.

## Uncertain findings

An uncertain finding has a score between the two cutoffs of `threshold`, with
the reason `applicability` when the model was unsure the subject is present and
`conformance` when it was unsure the assertion holds. Applicability is decided
first, so a segment uncertain on both counts has the reason `applicability`.

Uncertain findings are a reason to [refine a trait's wording](refining.md),
never to edit the code. They get no finding IDs and leave the exit code alone.

The default `threshold` is `[0.45, 0.55]`. Both cutoffs lie between 0 and 1, and
equal cutoffs, such as `[0.6, 0.6]`, turn uncertain findings off. A changed
threshold reinterprets saved scores without asking the model again, and drops
dismissals of segments that are no longer suspicions. See
[from probabilities to verdicts](how-checks-work.md#from-probabilities-to-verdicts).

## Incomplete checks

A check that could not finish is listed with its reason, such as a rate limit or
a timeout, and retried on the next run. Never edit code on the basis of an
incomplete check.

## Exit codes

`traits check` exits with `0` when nothing is suspicious, `1` when a suspicion
remains or traits contradict each other, `2` when something could not be
assessed and `3` when the setup has to be fixed. Uncertain findings alone leave
it at `0`. See [the CLI](cli.md#traits-check).
