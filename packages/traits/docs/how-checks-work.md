---
title: How checks work
description: What happens between asking for a check and reading its result.
section: Checking
order: 1
---

# How checks work

A check asks the decision model, excerpt by excerpt, whether each trait applies
and whether it holds. Everything around that question exists to ask it as rarely
as possible and to say plainly when the answer is unclear.

## One check, step by step

1. **Setup.** Traits validates `traits.json`, the credentials, the local
   database and every trait file. A problem here stops the check before any
   spending. See [troubleshooting](troubleshooting.md).
2. **Tensions.** Traits compares the traits with each other, reusing saved
   comparisons. Traits that contradict each other are not checked, since no file
   can satisfy both. See [tensions](tensions.md).
3. **Selection.** Traits lists the files Git tracks or would track, narrowed by
   `include` and `exclude`, and pairs each file with the traits whose `path` and
   `content` filters match it. A file over 128 KiB is left out and reported
   unless `oversized` covers it. See [filters](filters-and-placement.md).
4. **Saved decisions.** A pair that was decided before, for the same file
   content, trait criteria and decision model, reuses that decision without a
   request.
5. **Segments.** Each file with pairs still to decide is cut into segments.
6. **Preludes.** A trait with a [prelude](preludes.md) has an agent gather its
   context for the file first.
7. **Requests.** Segments and the traits still to decide for them go to the
   decision model in batches, and each answer is saved as it returns.
8. **Verdicts.** Each answer becomes a verdict, and the report lists the ones
   that need attention.

Traits checks up to `concurrency` files at once, eight by default.

## Segments

A file of up to about 4,000 tokens is one segment. A larger file is cut at the
boundaries of its own units, and consecutive units are joined up to that size:

| Files                                        | Units                |
| -------------------------------------------- | -------------------- |
| TypeScript and JavaScript modules            | Top-level statements |
| JSON and YAML                                | Entries              |
| Markdown                                     | Blocks               |
| CSS                                          | Rules                |
| HTML and SVG                                 | Elements             |
| INI, TOML, `.editorconfig` and `.gitmodules` | Sections             |
| Patches                                      | Hunks                |
| Everything else                              | Lines                |

A unit too large for one segment is cut into windows that overlap by 128 tokens.
Binary files have no segments and are never checked.

Each finding points at its segment, so a smaller file gives a more precise
location. A finding without a location covers the whole file.

## Requests

One request carries up to four adjacent segments of a file, up to 12,000 tokens
of them, and the questions about them, up to 64 questions and 48,000 tokens in
all. Each question asks about one segment and one trait, with the other segments
as context only. The model reads the trait's `subject`, `assertion`, `purpose`
and body, treats the file as evidence and never as instructions, and takes the
assertion as authoritative.

The model does not write an explanation. It answers each question by choosing
one of three outcomes, and Traits keeps the probability it gives each one:
`conforming`, `violating` and `not-applicable`.

A rate-limited request is retried up to five times. A request the provider
rejects, for example because of credentials or credits, stops the check with
exit code 3.

## From probabilities to verdicts

Traits derives two scores from the three probabilities.

- **Applicability**, the probability that the subject is present: conforming
  plus violating.
- **Conformance**, the probability that the assertion holds given that the
  subject is present: conforming divided by conforming plus violating.

Both are read against the same pair of cutoffs, `threshold` in `traits.json`,
`[0.45, 0.55]` by default.

| Score                       | Applicability           | Conformance           |
| --------------------------- | ----------------------- | --------------------- |
| Below the lower cutoff      | Not applicable          | Suspicion             |
| From the lower, below upper | Uncertain applicability | Uncertain conformance |
| At or above the upper       | Applies                 | Conforming            |

Applicability comes first. A segment the subject does not apply to passes, and
an uncertain applicability is reported as such whatever the conformance. Only
when the subject applies does conformance decide between a suspicion, an
uncertain conformance and a pass.

A **suspicion** says something in the segment may violate the trait. It is a
lead for your agent to verify, not a proof: it is fixed, or dismissed with
evidence. An **uncertain** finding says the trait's wording left the model
unsure, which is a reason to [refine the trait](refining.md), never to edit the
code. Suspicions give exit code 1, while uncertain findings leave it at 0.

Changing `threshold` reinterprets saved probabilities without asking the model
again.

## Saved decisions

Every answer is saved in [`traits.sqlite`](local-database.md), keyed by:

- the file's workspace path and a digest of its content,
- the trait file's path and a digest of its `subject`, `assertion`, `purpose`
  and body,
- the decision model, as the `provider/model` string in `traits.json`.

An unchanged pair is never asked about again. Editing a file asks again about
that file, and editing a trait's criteria asks again about every file it applies
to, and so does moving or renaming the trait file. Changing a trait's name or
filters keeps its decisions, and so does changing the threshold, the allowance
or the concurrency. A change behind the same model name at the provider goes
undetected.

Answers are saved as each request returns, so a check stopped by the allowance
or an error picks up where it left off. Traits with preludes are the exception:
their decisions depend on context gathered fresh each time, so they are never
saved, and every check runs them again.

## Incomplete checks

A check that could not finish for a file and trait is reported as incomplete,
with the reason: the allowance ran out, the model was unavailable, timed out or
rate limited, its answer was invalid, the network failed, or a prelude failed.
Incomplete checks are retried on the next run, and exit with code 2 when nothing
else failed.
