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
    dismissed  2:5–3:1    traits/example.md
    suspicion  12:1–14:8  traits/prefer-constants.md

  other.ts
    suspicion  4:1–4:8  traits/example.md
```

Findings with the same range are ordered by trait path. Narrow terminals move
overflowing columns to indented lines, and redirected output keeps the file
headings and indentation without color.

During a check, interactive stderr shows the completed check count and up to
eight checks grouped by file. A spinner marks a running check. A ✗ marks a
recent suspicion, which review may later dismiss. The final report includes all
remaining findings.

Use `traits check --verbose` to see every assessed segment, including conforming
segments and those the subject does not apply to, with the original scores, the
current cutoffs and each dismissal reason. Files excluded by a filter have no
segment scores. A dismissal stays listed while it applies, and counts as a pass.

## Through MCP

The `check` tool's response is compact by default: suspicions with the guidance
of each trait they violate, unfinished checks, contradicting traits and
uncertain findings. Pass `{ "verbose": true }` to include every assessed segment
in `report.findings`, even when the run passes, and the guidance of passing
traits.

Each finding gives the path, the trait, an optional source range, the scores,
the threshold and a verdict. Read the outcome from `finding.verdict._tag`:
`Suspicion`, `Uncertain`, `Dismissed` and so on. A `Dismissed` or `Uncertain`
verdict includes a `reason`. Only a `Suspicion` has `metadata`, with the `id`
that [`dismiss`](fixing.md#through-mcp) takes and a `dismissible` flag. Every
`check` call issues new IDs.

Traits refer to trait files by workspace-relative path. The same path keys
`report.guidance` and `report.uncertain`.

`scores.probabilities` holds the model's `conforming`, `violating` and
`not-applicable` probabilities, from which `scores.applicability` and
`scores.conformance` are derived. `scores.conformance` is left out only when
applicability is zero. See
[from probabilities to verdicts](how-checks-work.md#from-probabilities-to-verdicts).

### Inspecting the last check

`inspect` reads the latest successful check of the session again, without
issuing new IDs or spending allowance. Filter it by file, by trait or both:

```json
{ "path": "src/example.ts", "trait": "traits/avoid-mutation.md" }
```

An optional `location` filter, such as
`{ "start": { "line": 2, "column": 1 }, "end": { "line": 4, "column": 1 } }`,
selects the segments that overlap it and the whole-file findings. Coordinates
are one-based, columns count UTF-16 code units, and the end is exclusive.

The response is `{}` before the first successful check. After it, `snapshot`
holds the model, threshold, file and trait pins, trait definitions, findings,
incomplete checks and filter exclusions, with accepted dismissals applied. It
does not read files again, so call `check` after changes.

## Uncertain findings

An uncertain finding has a score between the two cutoffs of `threshold`, with
the reason `applicability` when the model was unsure the subject is present and
`conformance` when it was unsure the assertion holds. Applicability is decided
first, so a segment uncertain on both counts has the reason `applicability`.

`traits check` lists the trait and location of each one, and `--verbose` adds
the subject, assertion, threshold range and scores. Through MCP,
`report.uncertain` groups them by trait, with the trait's wording and every
uncertain segment in the order checked. A segment without a location covers the
whole file.

Uncertain findings are a reason to [refine a trait's wording](refining.md),
never to edit the code. They get no finding IDs and leave the exit code alone.

The default `threshold` is `[0.45, 0.55]`. Both cutoffs lie between 0 and 1, and
equal cutoffs, such as `[0.6, 0.6]`, turn uncertain findings off. A changed
threshold reinterprets saved scores without asking the model again, and drops
dismissals of segments that are no longer suspicions.

## Incomplete checks

A check that could not finish is listed with its reason, such as an exhausted
allowance or a failed prelude, and retried on the next run. Never edit code on
the basis of an incomplete check. Through MCP, a `RateLimitError` may carry
`retryAfterSeconds`. See
[incomplete checks](how-checks-work.md#incomplete-checks).

## Exit codes

`traits check` exits with `0` when nothing is suspicious, `1` when a suspicion
remains or traits contradict each other, `2` when something could not be
assessed and `3` when the setup has to be fixed. Uncertain findings alone leave
it at `0`. See [the CLI](cli.md#traits-check).
