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
4. **Segments.** Traits cuts each selected file into segments.
5. **Saved decisions.** Traits looks up each segment's saved scores and passes
   for the applicable traits.
6. **Requests.** The decision model receives one segment at a time, with a batch
   of trait questions. Traits saves each batch as it returns.
7. **Verdicts.** Each answer becomes a verdict, and the report lists the ones
   that need attention.

Traits checks up to `concurrency` files at once, eight by default. The same
limit applies to segments in flight across all files.

## Segments

A file of up to about 4,000 tokens is one segment. A larger file is cut at the
boundaries of its own units, such as the top-level statements of a TypeScript
module, the blocks of a Markdown file or the entries of a JSON file, and
consecutive units are joined up to that size. Binary files are never checked.

Traits caches the latest segment boundaries for each file in `traits.sqlite`.
Unchanged files skip parsing and tokenization when the segmenter version and
token settings match. The cache stores offsets and a digest without source text.

Each finding points at its segment, so a smaller file gives a more precise
location. A finding without a location covers the whole file.

## Requests

Each request contains one segment's text and workspace-relative file path. The
model sees no line numbers or neighboring segments. Each question supplies one
trait's `subject`, `assertion`, `purpose` and body. The model treats the excerpt
as evidence and the assertion as authoritative. If the questions exceed a
request limit, Traits sends the same segment with each batch of questions.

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

- the file's workspace path and a digest of the segment's text,
- a digest of the trait's `subject`, `assertion`, `purpose` and body,
- the decision model, as the `provider/model` string in `traits.json`.

Editing a file asks again only about segments with new text. Identical segments
in the same file share a decision, even at different locations. Moving the file
changes its path and asks again about all its segments.

Moving or renaming a trait keeps its decisions. Changing its criteria asks again
wherever it applies. Changing filters, the threshold or concurrency keeps saved
scores. A change behind the same model name goes undetected.

Answers are saved as each request returns, so a check stopped by an error picks
up where it left off.

## Incomplete checks

A check that could not finish for a file and trait is reported as incomplete,
with the reason: the model was unavailable, timed out or rate limited, its
answer was invalid, or the network failed. Incomplete checks are retried on the
next run, and exit with code 2 when nothing else failed.
