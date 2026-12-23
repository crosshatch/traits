# Eval findings

This report records what the first round of evals showed about how Traits judges
code, and where the eval system itself falls short. It covers work done in
December 2026 against one repository and one decision model. Read the numbers as
direction, not proof. [Limits of these results](#limits-of-these-results) says
why.

**The eval system described here no longer exists.** It was built to produce
these results and then removed, with its command, its code, its tables and all
69 cases. This report is the record of it. Where the text says what the system
does, read it as what the system did. The engine it measured is unchanged, and
so is the rename of `traits evaluate` to `traits check` made in the same work.

Three words are used throughout. A _case_ is a labelled example for one trait.
An _eval_ is a run of the cases. A _check_ is what `traits check` does to real
files.

The report has two parts. The first, up to [Recommendations](#recommendations),
says what was found. The second, from [Resuming this work](#resuming-this-work),
holds what someone needs to build the system again and do it better: what was
built, what was decided and why, what a new design has to respect, how each
experiment was run and what every case did in every run.

## Summary

- **Segment size matters more than anything else tried.** Asking about one
  statement at a time, as the engine does now, gave the most false positives and
  the most inconclusive answers. Asking about a whole file gave the fewest, at
  under a third of the cost.
- **Small segments fail by losing context.** Most false positives at statement
  size came from segments that cannot show the evidence the trait needs, such as
  an import in one segment and its use in another.
- **Whole files fail by losing location.** A whole-file answer is right more
  often but says only that the file violates. It does not say where.
- **Rewording the criteria removed inconclusive answers** on large segments and
  made no difference on small ones.
- **Assessing a file whole and then refining only what was flagged** kept the
  accuracy of whole files and recovered some location, at about twice the cost
  of whole files alone. This was simulated, not built.
- **The same false positives keep coming back.** Dismissals are tied to one
  version of a file, so every edit raises them again. This repository's database
  holds 1,513 dismissed segments across 82 traits.
- **The eval system as built was not fit for a trait ecosystem.** The cases were
  written by hand from one codebase, covered 14 of 67 traits, did not ship with
  the traits, and gated nothing.

## What an eval measures

A check cuts each file into segments and asks the decision model one question
per segment and trait: is this segment compliant, a violation or not applicable?
The model answers with three probabilities. Traits turns those into a verdict
with the `threshold` in `traits.json`.

An eval asks the same question about a case and compares the answer with the
label. A case fails when:

- an expected violation is missed
- a violation is reported where none is expected, a false positive
- the subject is misjudged: a `compliant` case shows no subject, or a
  `not-applicable` case shows a compliant one

Expectations are tied to the content through excerpts, not to segments. The same
cases can therefore score any segmentation.

An eval covers only this judging step. It does not cover reflection, trait
changes, fixes or preludes.

## The case set

| Property             | Value                                             |
| -------------------- | ------------------------------------------------- |
| Cases                | 69                                                |
| Traits covered       | 14 of 67: 10 project traits and 4 standard traits |
| Expected violations  | 37, in 34 cases, 29 of which locate them          |
| Compliant cases      | 22                                                |
| Not-applicable cases | 13                                                |
| Small cases          | 44, with 4 to 74 lines and a median of 16         |
| Large cases          | 25, with 106 to 479 lines and a median of 234     |
| Content by file type | 57 TypeScript, 10 Markdown, 2 JSON                |
| Largest case         | About 4,700 tokens                                |

The small cases were written by hand as minimal examples. The large cases are
real source files from this repository, some with a violation planted in them.
They exist because most small cases fit in a single chunk at every size tried,
so they cannot tell one chunk size from another.

All 69 cases and their labels were written by an agent in one session. No person
reviewed the labels one by one.

## How the current engine does

The engine today cuts source at statement boundaries, with segments of at most
1,024 tokens, and packs up to four segments into one request.

| Measure                   | Result   |
| ------------------------- | -------- |
| Cases passing             | 59 of 69 |
| Small cases passing       | 39 of 44 |
| Large cases passing       | 20 of 25 |
| Expected violations found | 33 of 37 |
| False positives           | 13       |
| Inconclusive segments     | 13       |
| Segments assessed         | 918      |
| Cost of one run           | $0.037   |

The ten failures fall into three groups.

- **False positives, six cases.** One large case with a single deep import
  produced eight false positives on other statements of the file. The affected
  traits are `import-other-directories-through-barrels`,
  `drizzle-row-modules-in-tables`, `inline-command-specific-cli-flags` and
  `namespace-reexports-for-multi-export-schema-modules`. Five of the six cases
  pass as soon as statements are grouped, which points to missing context.
- **Missed violations, three cases.** A constant declared far from its one use,
  and a `yield*` inside a call argument in a long test, were both missed.
  Neither half is a violation alone. A third, in
  `default-malformed-informational-usage-to-zero`, was missed with an
  inconclusive answer.
- **One case that every configuration fails.** An error class without the
  `Error` suffix, in a 300-line file, was missed by every run. Either the trait
  or the case needs attention.

## Segmentation experiments

Each row is one run over the same 69 cases. _Chunks_ joins neighbouring
statements until the token budget is reached. _Located_ is the share of flagged
lines that lie inside an expected excerpt, for violations that were found. A
higher share means a more precise location.

| Segmentation            | Passing | Small | Large | Found | False positives | Inconclusive | Segments | Located | Cost   |
| ----------------------- | ------- | ----- | ----- | ----- | --------------- | ------------ | -------- | ------- | ------ |
| Per statement (current) | 59      | 39    | 20    | 33    | 13              | 13           | 918      | 7%      | $0.037 |
| Chunks of 256 tokens    | 65      | 43    | 22    | 34    | 2               | 5            | 374      | 6%      | $0.020 |
| Chunks of 1,024 tokens  | 63      | 43    | 20    | 34    | 3               | 1            | 131      | 3%      | $0.013 |
| Whole file              | 64      | 43    | 21    | 35    | 2               | 1            | 67       | 1%      | $0.011 |

Passing is out of 69, small out of 44, large out of 25 and found out of 37.

What this shows:

- **Any grouping beats single statements.** Moving from statements to chunks of
  256 tokens removed 11 of 13 false positives and fixed four of five failing
  small cases.
- **Bigger is cheaper and no less accurate.** Whole files cost 29% of what
  statements cost and found two more violations.
- **Location is poor everywhere.** Even at statement size only 7% of flagged
  lines were inside the expected excerpt. A statement here is often a whole
  function or test, so one flagged segment can still span a hundred lines.
- **Large cases are the hard ones.** Every configuration failed between three
  and five of the 25.

## Criteria wording

The model is told what each label means. The current wording is:

- compliant: "The subject is present in the target excerpt and it meets the
  assertion."
- violation: "The target excerpt demonstrates a breach of the assertion."

A large segment can hold several subjects, most of them compliant, which leaves
the model unsure which label fits. A second wording says what to do in that
case:

- compliant: "The subject is present in the target excerpt and every instance of
  it there meets the assertion."
- violation: "At least one part of the target excerpt demonstrates a breach of
  the assertion, even when the rest of the excerpt meets it."

| Segmentation           | Wording  | Passing | Found | False positives | Inconclusive |
| ---------------------- | -------- | ------- | ----- | --------------- | ------------ |
| Per statement          | Current  | 59      | 33    | 13              | 13           |
| Per statement          | Reworded | 59      | 34    | 14              | 9            |
| Chunks of 256 tokens   | Current  | 65      | 34    | 2               | 5            |
| Chunks of 256 tokens   | Reworded | 64      | 33    | 1               | 2            |
| Whole file             | Current  | 64      | 35    | 2               | 1            |
| Whole file             | Reworded | 65      | 35    | 2               | 0            |
| Chunks of 2,048 tokens | Reworded | 65      | 35    | 2               | 1            |

The rewording reduces inconclusive answers at every size. It changes pass counts
by at most one case in either direction, which is within what this case set can
resolve. With the rewording, every small case passes at chunk sizes of 256
tokens and above.

The reworded criteria are not in the engine. They were tried through a temporary
switch that has been removed.

## Two stages

Whole files are accurate and cheap but do not locate. Small chunks locate better
but cost more. A two-stage check would assess each file whole, then ask again in
chunks of 256 tokens only inside what the first pass flagged.

This was simulated by combining two saved runs. It was not built, so the second
stage did not see the first stage's answer.

| Approach                         | Passing | Found | False positives | Inconclusive | Segments | Located | Cost   |
| -------------------------------- | ------- | ----- | --------------- | ------------ | -------- | ------- | ------ |
| Whole file, reworded             | 65      | 35    | 2               | 0            | 67       | 1%      | $0.011 |
| Two stages, reworded (simulated) | 65      | 35    | 2               | 0            | 231      | 3%      | $0.024 |

Accuracy is unchanged and the located share rises from 1% to 3%, for about twice
the cost. That is still two thirds of what the current engine costs.

## Other observations

- **The model is repeatable.** Running the same cases twice with
  `openrouter/google/gemini-decision-2` gave identical answers. Differences
  between runs here come from the change under test, not from chance. This may
  not hold for other models.
- **Evals are cheap.** A full run of 69 cases cost between one and four cents.
  Cost is not what limits how many cases there can be.
- **Traits are sensitive to their own wording.** Changing a few words in the
  purpose of one metatrait made it flag eight trait files it had passed before.
  A reworded trait has to be measured again, not assumed equivalent.
- **Dismissals do not last.** A dismissal belongs to one version of a file and
  one version of a trait. Renaming a command across the codebase reset about 130
  of them, and each had to be verified and dismissed again. Three later edits to
  one test file raised the same six false positives each time.
- **Dismissals are concentrated.** Of the 1,513 dismissed segments saved in this
  repository's database, 181 belong to
  `namespace-import-without-duplicate-named-imports`, 173 to
  `pipe-immediate-curried-applications`, 128 to
  `constructor-modules-export-make`, 91 to
  `named-effect-fn-for-effectful-functions` and 83 to
  `yield-before-call-arguments`. Only the last has any cases. The count includes
  the same finding dismissed again on later versions of a file.
- **Some traits could not have cases.** `traits eval` rejected a trait with a
  prelude or without an assertion.

## Limits of these results

- **The sample is small.** With 69 cases, a difference of one or two cases
  between configurations means nothing. Only the gap between statements and
  everything else is large enough to trust.
- **The labels are unreviewed.** One agent wrote the cases and decided what each
  should expect.
- **One codebase, mostly one language.** Every case comes from this repository,
  and 57 of 69 are TypeScript written with Effect.
- **One model.** Nothing here says how another decision model behaves.
- **The reworded criteria were designed on the cases that scored them.** There
  was no held-out set, so their benefit is likely overstated.
- **No file is large.** The biggest case is about 4,700 tokens. Nothing here
  says what happens to a 20,000-token file assessed whole.
- **Traits were tested alone.** A real check packs several traits and segments
  into one request. Cases never exercise that.
- **One label was changed after seeing results.** A large case first labelled
  `compliant` was misjudged by every run. On inspection the file holds no
  subject of its trait, so the case was relabelled `not-applicable`. The label
  is now right, but the results prompted the review.
- **Small edits to cases move the totals.** Renaming a command across the
  repository changed the content of 23 cases. Running the same configurations
  again, with that change and the relabelled case, moved totals by up to two
  cases.
- **The experiments cannot be rerun from the repository.** The scripts that
  changed segmentation, simulated two stages and generated the large cases were
  temporary and were not kept.
  [How the experiments were run](#how-the-experiments-were-run) describes each
  one closely enough to build again. The nine runs in the tables above were
  saved in one local `traits.sqlite` and were deleted with the system. The
  numbers in this report are all that is left of them.

## Where the eval system falls short

The scoring holds up: cases sit beside their trait, expectations survive changes
to segmentation, runs keep probabilities so they can be read again under another
threshold, and cases go through the same code as a check. The system around the
scoring does not yet suit a collection of traits that many projects install.

1. **Cases come from the wrong source.** They are written by hand, while real
   use produces labelled examples for free. Every dismissal is a verified false
   positive with a written reason, and every fixed violation is a verified
   positive. None of that reaches the evals.
2. **Coverage is thin and invisible.** 14 of 67 traits have cases, and nothing
   reports which traits are unmeasured.
3. **Cases do not travel with traits.** The package publishes
   `std.traits/**/*.md` only. A project that installs the standard traits cannot
   find out how they behave under its own decision model.
4. **Nothing is enforced.** Failing cases do not fail the command. A regression
   is caught only against a baseline in a local database, which continuous
   integration and other contributors do not have.
5. **Every run asks about everything.** There is no way to run one trait's
   cases, and no result is reused when the case, the trait, the model and the
   engine are all unchanged.
6. **Pass and fail hide the margin.** A case that passes just inside the
   threshold looks the same as one that passes easily. Totals mix all traits
   together, with no precision or recall for each trait.

## Recommendations

For the engine:

1. Stop assessing single statements. Assess a file whole when it fits in about
   4,000 tokens, and split larger files at top-level boundaries, packing pieces
   up to that budget.
2. Adopt the reworded criteria, after scoring them on cases they were not
   designed against.
3. Build the second stage for real if findings need a location more precise than
   the file or chunk.

For the eval system, in order:

1. **Harvest cases from use.** Turn a dismissal into a `compliant` or
   `not-applicable` case and a fixed violation into a `violation` case, with a
   person confirming the label. This is the only source that grows as traits are
   used.
2. **Make cases a contract.** Publish them with their traits. Require every case
   to pass unless its file marks it as a known failure. Continuous integration
   then needs no baseline and no saved state.
3. **Report for each trait.** Show precision, recall, the margin from the
   threshold and which traits have no cases.
4. **Make runs cheap to repeat.** Run the cases of one trait or of changed
   traits only, and reuse results when nothing they depend on has changed.
5. **Widen what is tested.** Add other decision models, cases packed alongside
   other traits, and code in other languages.

With the second change, a run history in `traits.sqlite` stops being what says
whether a trait is good. It remains useful for experiments on the engine, like
the ones in this report.

## Resuming this work

Everything below is for whoever builds this again. Paths are relative to
`packages/traits/`.

### What was built

None of this is in the repository now. It is described so that it can be built
again, or built differently on purpose.

**The case format.** A case was a YAML file in a `.cases` directory beside its
trait and named after it. The cases of `traits/direct-callbacks.md` went in
`traits/direct-callbacks.cases/`, one file each.

```yaml
path: src/list.ts
expect: violation
at:
  - "items.map((item) => render(item))"
content: |
  import { render } from "./render.ts"

  export const list = (items: ReadonlyArray<string>) =>
    items.map((item) => render(item))
```

- `path` is the workspace-relative path the content was assessed under. The
  trait's `path` filter and the choice of segmenter both saw it. No file had to
  exist there.
- `content` is the file content to assess.
- `expect` is `violation`, `compliant` or `not-applicable`.
- `at` lists excerpts of the content that each hold one expected violation.
  Without `at`, a violation anywhere in the content was expected.

Unknown fields were rejected. Case files were left out of the files that
`traits check` selects.

**Scoring.** One case gave these numbers, under a threshold:

- _segments_: segments the model assessed
- _expected_: one for each excerpt in `at`, or one for a `violation` case
  without `at`
- _missed_: expected violations that no violating segment overlaps
- _false positives_: violating segments that overlap no expected violation
- _inconclusive_: segments whose applicability or adherence fell between the
  cutoffs
- _subject misjudged_: a `compliant` case with no compliant segment and no
  violating one, or a `not-applicable` case with a compliant segment
- _flagged lines_: the lines of violating segments that overlap an excerpt
- _labelled lines_: those of the flagged lines that lie inside an excerpt. The
  located share in this report is labelled lines over flagged lines.

A case passed with nothing missed, no false positive and its subject judged
correctly. A case whose trait could not be assessed was incomplete, which is
neither.

**The command.**

```sh
traits eval                     # ask the model, score every case and save the run
traits eval --label before      # save the run under a name
traits eval --baseline before   # compare with a saved run
traits eval --from before       # score a saved run without asking the model
traits eval runs                # list the saved runs
```

`--from` and `--baseline` took a run's number or its label. A comparison listed
the cases that now fail and the cases that now pass, among cases whose files
were unchanged since the saved run. The command exited with 1 when a case that
passed in the baseline now failed, 2 when a case could not be assessed and 3
when the setup had to be fixed.

**The tables.** Three tables held saved runs.

| Table           | Columns                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `case_runs`     | `id`, `label` (unique, may be null), `model` (a row of `models`), `requests`, `input`, `output`, `cost` in nanodollars, `unpriced`, `created`                                        |
| `case_results`  | `id`, `run` (deleted with its run), `path` and `digest` of the case, `traitPath` and `traitDigest`, `excluded` (`path`, `content` or null), `incomplete` (a reason as JSON, or null) |
| `case_segments` | `id`, `result` (deleted with its result), `startLine`, `startColumn`, `endLine`, `endColumn` (all null for a whole file), and the three probabilities                                |

**The modules.**

| Piece                                                               | Where it was                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Case format and its validation                                      | `Cases/Case.ts`                                                                       |
| Finding and reading cases, and refusing traits that cannot have any | `Cases/CaseResolver.ts`, two functions in `Trait/TraitLocation.ts`                    |
| Running cases through the check code                                | `Cases/run.ts`                                                                        |
| What a run holds                                                    | `Cases/CaseRun.ts`                                                                    |
| Scoring a run under a threshold                                     | `Cases/CaseScore.ts`, `Cases/score.ts`                                                |
| Comparing two runs                                                  | `Cases/Comparison.ts`                                                                 |
| Saving, finding and listing runs                                    | `Cases/CaseRunStore.ts`, `Tables/CaseRunRow.ts`                                       |
| The command                                                         | `Cli/commands/eval.ts`, `Cli/commands/eval/runs.ts`                                   |
| Tests                                                               | `test/Cases.test.ts`, and parts of `test/CliStartup.test.ts` and `test/Prune.test.ts` |
| A guide for people writing cases                                    | `docs/cases.md`                                                                       |

Four changes outside those files were also removed:

- an assessment store that finds nothing and saves nothing, beside the real one
  in `AssessmentStore.ts`
- a filter in `Input/InputResolver.ts` that kept case files out of a check
- a condition in `Database/Prune/assessments.ts` that kept a model row while a
  saved run referred to it
- a schema of the three labels, derived from `criteria` in
  `Check/Compliance/ComplianceDecision.ts`

**The cases.** The 44 small cases were hand-written and are gone. The 25 large
ones can be rebuilt from the table in [The large cases](#the-large-cases).

| Trait                                                 | Collection | Violation | Compliant | Not applicable | Of which large |
| ----------------------------------------------------- | ---------- | --------- | --------- | -------------- | -------------- |
| `default-malformed-informational-usage-to-zero`       | Project    | 3         | 2         | 3              | 2              |
| `domain-neutral-process-helpers-in-util`              | Project    | 1         | 1         | 1              | 0              |
| `drizzle-row-modules-in-tables`                       | Project    | 3         | 2         | 1              | 1              |
| `import-other-directories-through-barrels`            | Project    | 4         | 1         | 2              | 2              |
| `inline-command-specific-cli-flags`                   | Project    | 1         | 3         | 1              | 1              |
| `namespace-reexports-for-multi-export-schema-modules` | Project    | 2         | 1         | 1              | 0              |
| `separate-standard-and-project-traits`                | Project    | 2         | 2         | 0              | 0              |
| `shared-schemas-in-schema-directory`                  | Project    | 2         | 3         | 1              | 2              |
| `trait-not-rule-terminology`                          | Project    | 9         | 3         | 1              | 7              |
| `trait-views-from-variant-schema`                     | Project    | 3         | 2         | 1              | 3              |
| `error-suffix-on-error-classes`                       | Standard   | 1         | 1         | 0              | 2              |
| `inline-single-use-constants`                         | Standard   | 1         | 0         | 1              | 2              |
| `params-object-for-three-or-more-parameters`          | Standard   | 1         | 0         | 0              | 1              |
| `yield-before-call-arguments`                         | Standard   | 1         | 1         | 0              | 2              |

The standard traits had large cases only.

### The engine

The engine is as it was, and these paths exist. Each experiment replaced one or
more of these parts for the length of a run:

| Part                                       | Where                                                         | Current value                                                                               |
| ------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| How a file is cut                          | `Segmentation/Segmenter.ts`, `Segmentation/DefaultSegmenter/` | One segmenter for each file type. TypeScript is cut at statements.                          |
| How large a segment may be                 | `Segmentation/SegmentationPolicy.ts`                          | `maxTokens: 1024`, `overlapTokens: 128`                                                     |
| How segments and questions share a request | `Decision/DecisionPolicy.ts`                                  | `maxPackSegments: 4`, `maxPackTokens: 12000`, `maxQuestions: 64`, `maxRequestTokens: 48000` |
| What the model is told each label means    | `criteria` in `Check/Compliance/ComplianceDecision.ts`        | See [Criteria wording](#criteria-wording)                                                   |
| How three probabilities become a verdict   | `verdict` in `Assessment/SegmentAssessment.ts`                | See below                                                                                   |

A verdict comes from two numbers. _Applicability_ is one minus the probability
of `not-applicable`. _Adherence_ is the probability of `compliant` divided by
the sum of the probabilities of `compliant` and `violation`. With the default
threshold of `[0.45, 0.55]`:

1. Applicability under 0.45 means not applicable. Between the cutoffs it means
   inconclusive.
2. Otherwise adherence under 0.45 means a violation, between the cutoffs means
   inconclusive, and above 0.55 means compliant.

### Decisions already made

Each of these was chosen on purpose in the system that was built. Depart from
one only with a reason.

- **Cases sit beside their trait**, in `<trait>.cases/`, one YAML file each. A
  trait that moves or is published can take its cases along. An example in the
  trait's body cannot also test the trait, because the body is sent to the
  model.
- **A case names content, not segments.** `at` holds excerpts of the content. A
  violating segment finds an expected violation when the two overlap. The same
  case can therefore score any way of cutting the file.
- **`expect` uses the model's own three labels.** One schema, derived from the
  engine's `criteria`, served both.
- **Only a `violation` case may have `at`**, and each excerpt must occur exactly
  once in the content. An excerpt that occurs twice has no single position.
- **A run stores probabilities, not verdicts.** `traits eval --from` can then
  score an old run under another threshold without asking the model.
- **Cases go through the same code as a check**, with an assessment store that
  reads and writes nothing. An eval never hits the cache and never fills it.
- **Each case is assessed against its own trait alone.**
- **Runs are saved in `traits.sqlite`**, not in files. A labelled run is kept
  until its label is used again. The 20 most recent unlabelled runs are kept.
- **Saved runs have their own tables.** The `assessments` and `segments` tables
  are a cache with one answer for each file version, trait version and model.
  Run history needs several answers for the same key, and must survive edits.
- **A result belongs to one version of a case.** Results are matched to cases by
  path and digest. Edit a case and its older results no longer count. The
  earlier runs in [Wider sweep](#wider-sweep) can no longer be scored for this
  reason.
- **A failing case did not fail the command.** `traits eval` exited with 1 only
  when a case that passed in the `--baseline` run now failed.
- **"Check" and "eval" are different words for different things**, enforced by
  the project trait `check-and-eval-terminology`.

### Constraints a new design must respect

These are facts about the system as it stands. Each one bears on a
recommendation.

- **The decision model classifies and writes nothing.** Every run shows zero
  output tokens. The model cannot quote or point at the offending text. A
  finding's location is the location of the segment that was asked about, so
  segment size is the precision of every finding.
- **A dismissal belongs to a segment.** With whole-file segments, one dismissal
  would silence a trait for the whole file. Larger segments need a decision
  about what a dismissal covers before they ship.
- **The assessment cache does not know the engine.** Its key is the path, the
  trait path, the model, the file digest and the trait digest. Change
  segmentation or the criteria, and every saved assessment still looks current.
  Any change to the engine needs either an engine fingerprint in the key or a
  cleared cache.
- **A dismissal does not keep the file content.** The database holds the path,
  both digests, the segment's position and the reason. Turning an old dismissal
  into a case needs the file at that version, from the working tree or from
  version control. Harvesting at the moment of dismissal avoids the problem.
- **An existing `traits.sqlite` is never changed for the user.** When the tables
  differ from what the code expects, Traits stops and prints the statements to
  apply. Every new table or column for evals has that cost for every project.
- **Only `std.traits/**/*.md` is published.** Cases are YAML files in
  directories beside the traits, so they are left out of the package.
- **Cases were found in the workspace only.** Nothing covered cases for traits
  that come from an installed package.
- **A trait with a prelude or without an assertion cannot have cases.**
- **A real check asks about several traits and segments in one request.** A case
  asks about one trait.
- **Cost follows input tokens, and input tokens follow the number of segments.**
  Each question carries the trait and the instructions again. Packing more
  segments into a request cut requests from 918 to 67 and cost by 6%.
- **Repeatability was shown for one model.** Requiring identical answers from
  run to run is safe for `openrouter/google/gemini-decision-2` and unknown
  elsewhere.

### Starting points for each recommendation

**Larger segments.** The experiment wrapped the default segmenter. The real
change belongs inside `Segmentation/DefaultSegmenter/`. Settle these first:

- what a dismissal covers when a segment is a whole file
- how saved assessments made with the old segmentation are retired
- how a file above the token budget is split, which no case here exercises well
- whether reports and `traits check --fix` still work with findings that have no
  position

**Reworded criteria.** The change is two strings in
`Check/Compliance/ComplianceDecision.ts`. Before adopting it, write new cases
without looking at how either wording scores them, then compare the wordings on
those cases only.

**Two stages.** The simulation kept the whole-file verdict unless a chunk inside
a flagged file also violated. Keep that property: a second stage that finds
nothing must not clear the first. Do not make the second stage one statement at
a time. That variant brought the false positives back, 17 against 2.

**Harvesting cases.** Two places produce labelled examples:

- `Mcp/Dismiss.ts`, where an agent dismisses a finding with a reason. The file
  is on disk at that moment. The label is `compliant` or `not-applicable`, which
  someone has to choose. The reason usually says which.
- `traits check --fix`, where a violation is fixed. The content before the fix
  is a `violation` case with a known position. The content after is a
  `compliant` case.

A harvested case should record where it came from and why, for example
`source: dismissal` and the dismissal's reason. The backlog is large: 1,513
dismissed segments, of which only those whose file version still exists can be
recovered.

**Cases as a contract.** This needs three changes:

- a field in the case file that marks a known failure and says why
- an exit code of 1 when an unmarked case fails, and also when a marked case
  passes, so that stale markers are removed
- the case files added to `files` in `package.json`

Continuous integration then needs credentials for the decision model and a
spending limit. A full run costs between one and four cents today and grows with
the number of cases.

**Reports for each trait.** All of these can be computed from a saved run with
no new questions, because the run holds every segment's probabilities:

- _recall_: expected violations found, out of those expected
- _precision_: violating segments that overlap an expected excerpt, out of all
  violating segments
- _margin_: for each case, the smallest distance between a deciding probability
  and the nearest cutoff
- _coverage_: traits with no cases, with no `violation` case, or with no
  `compliant` case

**Cheap repeat runs.** Selecting cases by trait is a filter on the cases that
are discovered. Reusing results needs a key of case digest, trait digest, model
and engine. The tables above held both digests and the model. The engine
fingerprint does not exist. The package version would do as a coarse one.

**Wider tests.** Other models need a way to name the model for one run. Packing
needs a mode that asks about a case together with the other traits whose `path`
matches it, as a check would.

### Open questions

1. How does a project that installs the standard traits get their cases, and
   where do cases it harvests for a standard trait go?
2. Should a failing case block a merge when the judge is a paid, remote model?
   What happens when the provider is down?
3. How is a case scored with a model that is not repeatable?
4. Should a dismissal become a case that expects "anything but a violation", so
   that nobody has to choose between `compliant` and `not-applicable`?
5. Is a located share of 7% at statement size a fault of segmentation or of the
   measure? A statement is often a whole function, and the measure counts lines.
6. One case fails in every run. Is the trait at fault or the case? See
   [Results for each case](#results-for-each-case).
7. Once cases are a contract, is saved run history still worth its tables?

## How the experiments were run

Every run used the same steps:

1. Build the services that `traits eval` built.
2. Replace the segmenter, `SegmentationPolicy` and `DecisionPolicy` with the
   values under test.
3. Read every case, run them, and save the run.
4. Score the run under the threshold in `traits.json`, which is the default
   `[0.45, 0.55]`.

The model was `openrouter/google/gemini-decision-2` throughout. Every run in the
main tables used `maxPackSegments: 4` and `maxPackTokens: 12000`. Two of the 69
cases are settled by their trait's `content` filter without a question, so a run
asks about 67.

| Name in the tables               | Saved label                           | Segmenter | `maxTokens` | `overlapTokens` | Criteria |
| -------------------------------- | ------------------------------------- | --------- | ----------- | --------------- | -------- |
| Per statement (current)          | `baseline`                            | Default   | 1,024       | 128             | Current  |
| Chunks of 256 tokens             | `chunks-256`                          | Chunking  | 256         | 32              | Current  |
| Chunks of 1,024 tokens           | `chunks-1024`                         | Chunking  | 1,024       | 128             | Current  |
| Whole file                       | `whole-file`                          | Chunking  | 16,384      | 128             | Current  |
| Per statement, reworded          | `per-statement-any-breach`            | Default   | 1,024       | 128             | Reworded |
| Chunks of 256 tokens, reworded   | `chunks-256-any-breach`               | Chunking  | 256         | 32              | Reworded |
| Chunks of 2,048 tokens, reworded | `chunks-2048-any-breach`              | Chunking  | 2,048       | 128             | Reworded |
| Whole file, reworded             | `whole-file-any-breach`               | Chunking  | 16,384      | 128             | Reworded |
| Two stages, reworded             | `two-stage-whole-then-256-any-breach` | Combined  |             |                 | Reworded |

### The chunking segmenter

The chunking segmenter wraps the default one:

1. Collect the default segments of the file, in order.
2. Start a chunk with the first segment.
3. Add the next segment to the chunk when it begins exactly where the chunk ends
   and the joined text still fits `maxTokens`, by the engine's own token
   counter.
4. Otherwise close the chunk and start another with that segment.
5. A chunk that covers the whole file is emitted as a segment with no position,
   as the engine does for a file it does not cut.

`overlapTokens` was the smaller of 128 and an eighth of `maxTokens`. "Whole
file" is this segmenter with a budget of 16,384 tokens, above the largest case.

### The two-stage simulation

No code asked the model twice. Two saved runs were combined:

1. Take the whole-file run as the first stage and the run in chunks of 256
   tokens as the second.
2. For each first-stage segment that violates, find the second-stage segments of
   the same case that overlap it.
3. Replace the first-stage segment with those segments when at least one of them
   violates. Otherwise keep the first-stage segment.
4. Estimate the cost as the cost of the first run plus the second run's cost
   multiplied by the share of its segments that were used.

A segment violates when its applicability is at least 0.55 and its adherence is
under 0.45. In a real second stage the model would see only flagged files, and
could be told what the first stage found. Neither was tested.

### The large cases

A script built each large case from a real file of this repository:

1. Read the file.
2. Apply a short list of text replacements. The script stopped unless each piece
   of text to replace occurred exactly once.
3. Write a case whose `path` is the real file's path, whose `content` is the
   result and whose `at` is the planted text.

A case with no replacement is the real file, labelled on the belief that the
file is correct. The cases are copies. They do not follow later changes to the
files they came from.

| Trait                                           | Case                                                | Source file                   | Change                                                         |
| ----------------------------------------------- | --------------------------------------------------- | ----------------------------- | -------------------------------------------------------------- |
| `trait-not-rule-terminology`                    | `large-violation-one-sentence-in-readme`            | `docs/README.md`              | One sentence names a trait with the wrong word                 |
| `trait-not-rule-terminology`                    | `large-violation-two-distant-sentences-in-readme`   | `docs/README.md`              | Two sentences far apart do                                     |
| `trait-not-rule-terminology`                    | `large-compliant-readme-beside-cache-rules`         | `docs/README.md`              | None                                                           |
| `trait-not-rule-terminology`                    | `large-violation-tool-description`                  | `Mcp/Check.ts`                | One word in a tool description                                 |
| `trait-not-rule-terminology`                    | `large-violation-comment-in-test`                   | `test/Decision.test.ts`       | A comment added inside a test                                  |
| `trait-not-rule-terminology`                    | `large-violation-schema-description`                | `traits.schema.json`          | One word in a description                                      |
| `trait-not-rule-terminology`                    | `large-compliant-schema-beside-gitignore-rules`     | `traits.schema.json`          | None                                                           |
| `import-other-directories-through-barrels`      | `large-violation-deep-import-in-check`              | `Check/check.ts`              | One import goes past the barrel                                |
| `import-other-directories-through-barrels`      | `large-violation-two-deep-imports-in-command`       | `Cli/commands/check/check.ts` | Two imports do                                                 |
| `drizzle-row-modules-in-tables`                 | `large-violation-row-conversion-in-store`           | `Allowance/AllowanceStore.ts` | A row conversion function added                                |
| `shared-schemas-in-schema-directory`            | `large-violation-generic-schema-in-evolve`          | `Evolution/evolve.ts`         | A generic schema declared and used                             |
| `shared-schemas-in-schema-directory`            | `large-compliant-evolve-imports-shared-schemas`     | `Evolution/evolve.ts`         | None                                                           |
| `trait-views-from-variant-schema`               | `large-compliant-trait-module`                      | `Trait/Trait.ts`              | None                                                           |
| `trait-views-from-variant-schema`               | `large-violation-parallel-view-appended`            | `Trait/Trait.ts`              | A parallel struct appended at the end                          |
| `trait-views-from-variant-schema`               | `large-violation-view-by-mapfields-in-evolve`       | `Evolution/evolve.ts`         | A view derived with `mapFields`                                |
| `default-malformed-informational-usage-to-zero` | `large-violation-inline-spend-in-batches`           | `Decision/Batches.ts`         | Spend built inline from the response                           |
| `default-malformed-informational-usage-to-zero` | `large-not-applicable-batches-delegates-conversion` | `Decision/Batches.ts`         | None                                                           |
| `inline-command-specific-cli-flags`             | `large-compliant-check-command`                     | `Cli/commands/check/check.ts` | None                                                           |
| `error-suffix-on-error-classes`                 | `large-compliant-command-errors`                    | `Cli/commands/check/check.ts` | None                                                           |
| `error-suffix-on-error-classes`                 | `large-violation-unsuffixed-class`                  | `Cli/commands/check/check.ts` | `LoopRequiresFixError` renamed to `LoopRequiresFix` throughout |
| `inline-single-use-constants`                   | `large-not-applicable-constants-used-repeatedly`    | `Cli/Progress.ts`             | None                                                           |
| `inline-single-use-constants`                   | `large-violation-constant-far-from-use`             | `Cli/Progress.ts`             | A constant declared at the top and used once far below         |
| `params-object-for-three-or-more-parameters`    | `large-violation-three-positional-parameters`       | `Cli/Progress.ts`             | A third positional parameter added to a function               |
| `yield-before-call-arguments`                   | `large-compliant-decision-test`                     | `test/Decision.test.ts`       | None                                                           |
| `yield-before-call-arguments`                   | `large-violation-yield-in-assert-argument`          | `test/Decision.test.ts`       | A `yield*` folded into the argument of an assertion            |

## Results for each case

The 53 cases not listed passed in all nine runs. In a cell, M is a missed
violation, F a false positive and S a misjudged subject, each followed by a
count when above one. An empty cell is a pass.

The columns are the nine runs, in the order of the table in
[How the experiments were run](#how-the-experiments-were-run): with the current
wording, per statement (1), chunks of 256 (2), chunks of 1,024 (3) and whole
file (4). With the reworded criteria, per statement (5), chunks of 256 (6),
chunks of 2,048 (7), whole file (8) and two stages (9).

| Case                                                                                                | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   |
| --------------------------------------------------------------------------------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `error-suffix-on-error-classes/large-violation-unsuffixed-class`                                    | M   | M   | M   | M   | M   | M   | M   | M   | M   |
| `inline-single-use-constants/large-violation-constant-far-from-use`                                 | M   |     |     |     | M   |     |     |     |     |
| `inline-single-use-constants/large-not-applicable-constants-used-repeatedly`                        |     |     | F   | F   |     | F   | F   | F   | F   |
| `yield-before-call-arguments/large-violation-yield-in-assert-argument`                              | M   | M F |     | M   |     | M   | M   |     |     |
| `default-malformed-informational-usage-to-zero/violation-invalid-count-fails-spend`                 | M   |     |     |     | M   |     |     |     |     |
| `drizzle-row-modules-in-tables/not-applicable-store-that-only-queries`                              | F   |     |     |     | F   |     |     |     |     |
| `drizzle-row-modules-in-tables/large-violation-row-conversion-in-store`                             |     |     | M   |     |     | M   |     | M   | M   |
| `import-other-directories-through-barrels/large-violation-deep-import-in-check`                     | F8  |     |     |     | F9  |     |     |     |     |
| `import-other-directories-through-barrels/large-violation-two-deep-imports-in-command`              | F   |     |     |     | F   |     |     |     |     |
| `import-other-directories-through-barrels/violation-two-deep-imports-among-many`                    | F   |     |     |     | F   |     |     |     |     |
| `inline-command-specific-cli-flags/compliant-shared-flags-module`                                   | F   | F   | F   | F   | F   |     |     |     |     |
| `namespace-reexports-for-multi-export-schema-modules/compliant-namespaces-for-modules-with-helpers` | F   |     |     |     | F   |     |     |     |     |
| `shared-schemas-in-schema-directory/compliant-shared-schema-imported-with-field-docs`               |     |     |     |     | S   |     |     |     |     |
| `shared-schemas-in-schema-directory/large-compliant-evolve-imports-shared-schemas`                  |     |     | S   | S   |     |     | F   | F   | F   |
| `trait-not-rule-terminology/large-violation-one-sentence-in-readme`                                 |     |     | M F |     |     |     |     |     |     |
| `trait-views-from-variant-schema/large-violation-parallel-view-appended`                            |     | M   |     |     |     | M   |     |     |     |

What the table adds to the totals:

- **Eight cases fail only one statement at a time.** They are the reason to stop
  assessing single statements.
- **Four cases still fail in the recommended configuration**, whole files with
  the reworded criteria. Look at these first:
  - `large-violation-unsuffixed-class` is missed everywhere.
  - `large-not-applicable-constants-used-repeatedly` is a false positive in six
    of the seven runs that group statements. The model may not be counting uses
    across a long file.
  - `large-violation-row-conversion-in-store` is missed in four runs with no
    pattern in size.
  - `large-compliant-evolve-imports-shared-schemas` is wrong at every size of
    1,024 tokens and above.
- **Ten of the 16 are large cases**, and all four that still fail are large.
- **Results do not improve steadily with size.** Several cases pass at one size,
  fail at the next and pass again. A few cases either way is noise.

## Wider sweep

More configurations were run earlier, against an older version of 23 of the
cases. Their totals cannot be compared with the tables above, and the runs can
no longer be scored. They are recorded for the patterns they show.

Size, with four segments to a request. Each cell is cases passing of 69,
violations found of 37, false positives and inconclusive segments.

| Segmentation            | Segments | Cost   | Current wording | Reworded       |
| ----------------------- | -------- | ------ | --------------- | -------------- |
| Per statement           | 918      | $0.037 | 60, 34, 10, 14  | 60, 35, 11, 10 |
| Chunks of 128 tokens    | 751      | $0.032 | 61, 34, 2, 11   | 58, 33, 5, 7   |
| Chunks of 256 tokens    | 374      | $0.020 | 63, 34, 3, 3    | 63, 33, 1, 2   |
| Chunks of 512 tokens    | 213      | $0.016 | 60, 33, 5, 2    | 63, 35, 3, 0   |
| Chunks of 1,024 tokens  | 131      | $0.013 | 62, 34, 3, 1    | 61, 33, 3, 4   |
| Chunks of 2,048 tokens  | 89       | $0.011 | 60, 32, 2, 0    | 65, 36, 2, 1   |
| Chunks of 4,096 tokens  | 73       | $0.011 | 62, 34, 2, 1    | 64, 35, 2, 1   |
| Chunks of 16,384 tokens | 67       | $0.011 | 62, 34, 2, 1    | 65, 36, 2, 0   |

- Passing moves between 58 and 65 with no steady trend. Read the noise in this
  case set as about three cases.
- False positives and inconclusive segments fall sharply once statements are
  grouped, and that pattern holds in both wordings.
- Chunks of 128 tokens cost nearly as much as statements and are no more
  accurate than chunks of 256.

Packing, with the current wording. "All" puts every segment of a case in one
request.

| Segmentation           | Segments to a request | Requests | Cost   | Passing | False positives | Inconclusive |
| ---------------------- | --------------------- | -------- | ------ | ------- | --------------- | ------------ |
| Per statement          | 1                     | 918      | $0.038 | 57      | 16              | 11           |
| Per statement          | 4                     | 257      | $0.037 | 60      | 10              | 14           |
| Per statement          | All                   | 67       | $0.036 | 62      | 14              | 6            |
| Chunks of 256 tokens   | 4                     | 136      | $0.020 | 63      | 3               | 3            |
| Chunks of 256 tokens   | All                   | 67       | $0.020 | 62      | 2               | 3            |
| Chunks of 512 tokens   | 1                     | 213      | $0.016 | 60      | 3               | 2            |
| Chunks of 512 tokens   | 4                     | 94       | $0.016 | 60      | 5               | 2            |
| Chunks of 512 tokens   | All                   | 67       | $0.015 | 60      | 5               | 3            |
| Chunks of 1,024 tokens | 1                     | 131      | $0.013 | 60      | 3               | 2            |
| Chunks of 1,024 tokens | 4                     | 73       | $0.013 | 62      | 3               | 1            |

- Packing changes the number of requests and little else. Showing the model the
  neighbouring statements as context does not remove the false positives that
  asking about them together does.

Other things tried in the same round:

- **One cutoff in place of the band.** Cutoffs of 0.5, 0.7, 0.85 and 0.95 were
  applied to seven of the saved runs. Passing fell as the cutoff rose: 57 to 63
  at 0.5, 58 to 62 at 0.7, 54 to 56 at 0.85 and 43 to 48 at 0.95. The default
  near 0.5 was the best tried.
- **Other second stages**, after whole files with the reworded criteria. Chunks
  of 128 tokens gave 64 passing and 3 false positives. Chunks of 256 gave 65
  and 2. Single statements gave 62 and 17.
- **The same run twice.** Whole files with the reworded criteria gave the same
  totals and the same 108,309 input tokens both times.
