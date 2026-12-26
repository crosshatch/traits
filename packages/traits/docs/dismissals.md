# Reviewing deviations and dismissing false positives

A dismissal records why a finding is a false positive. You can ask an agent to
review findings through the CLI or submit verified dismissals directly through
[MCP](#recording-dismissals-through-mcp).

## Inspecting assessments

`traits check` shows deviations, dismissals, uncertain findings and unfinished
checks. A dismissal remains visible on later runs while it applies. It counts as
a pass and does not trigger another review.

Use `traits check --verbose` to see every assessed segment, including conforming
segments and those where the subject does not apply. The output includes the
original scores, the current cutoffs and each dismissal reason. Files excluded
by a filter have no segment scores.

The MCP `check` tool keeps its default response compact. Pass
`{ "verbose": true }` to include `report.findings` even when the run passes.
Each entry gives the path, trait, optional source range, scores, threshold and
verdict. Read the outcome from `finding.verdict._tag`. A `Dismissed` or
`Uncertain` verdict includes `reason`. Only a `Deviation` verdict has `metadata`
with an `id` and a `dismissible` flag. Both modes publish a new set of IDs.

Verbose MCP responses also include guidance for passing traits. To read the
latest successful check without issuing new IDs or spending allowance, call MCP
`inspect`. For example, to check a particular trait on one file, use

```json
{ "path": "src/example.ts", "trait": "traits/avoid-mutation.md" }
```

The `trait` field identifies the trait file by workspace-relative path. The same
path keys `report.guidance` and `report.uncertain`. The CLI uses this path in
progress updates and findings.

Both filters are optional. An optional `location` filter accepts a range such as
`{ "start": { "line": 2, "column": 1 }, "end": { "line": 4, "column": 1 } }`. It
selects overlapping segments and whole-file findings. Coordinates are one-based,
columns count UTF-16 code units, and the end is exclusive.

The response is `{}` before the first successful check in this session. After
that, `snapshot` contains the model, threshold, file pins, trait definitions and
pins, findings, incomplete checks and filter exclusions. It reflects accepted
dismissals. It does not reread files or check for edits. Call `check` again
after changes. Files skipped by every path filter have no digest because they
were never read.

`scores.probabilities` preserves the model's `conforming`, `deviation` and
`not-applicable` probabilities. Traits derives applicability and conformance
from those values for both new and cached decisions. The classifier does not
generate a written explanation. A dismissal reason comes from the reviewer.

## Reviewing uncertain scores

Traits uses one ordered pair of cutoffs for both decisions. The default in
`traits.json` is `"threshold": [0.45, 0.55]`. Both cutoffs must fall within the
interval from 0 to 1. Equal cutoffs disable the uncertain range. To preserve a
previous `"threshold": 0.6` setting, use `"threshold": [0.6, 0.6]`.

Changing the pair reuses cached scores, and ignores dismissals for segments that
no longer qualify as deviations.

| Score                         | Applicability      | Conformance          |
| ----------------------------- | ------------------ | -------------------- |
| Below 0.45                    | Subject absent     | Deviation            |
| 0.45 up to but excluding 0.55 | Review the subject | Review the assertion |
| 0.55 or above                 | Subject present    | Conforming           |

Traits checks applicability first. If the subject is absent, it skips the
segment. If the subject match is uncertain, the example gets the reason
`applicability` even when the assertion score is also uncertain. Only when the
subject applies does Traits interpret conformance, the probability that the
assertion holds given that the subject is present.

By default, `traits check` lists the trait and location of each uncertain
finding. Use `--verbose` to see the subject, assertion, threshold range and
scores.

MCP's `report.uncertain` groups uncertain scores by trait. Each group includes
the range, trait wording and every uncertain segment in the order checked. The
length of the `segments` array gives the total count. Each segment identifies
the file. A missing location means the whole file. Each segment and each verbose
finding includes `scores.applicability`. Traits omits `scores.conformance` only
when applicability is zero.

For `applicability`, inspect the source and consider whether the subject needs a
clearer scope. For `conformance`, look for ambiguity in the assertion. Propose
any revision with a concrete example. Uncertain scores never trigger source
edits, receive finding IDs or change the exit code. Incomplete checks still need
a retry.

## Reviewing findings with the CLI

By default, `traits check` stops after reporting findings. To request a review,
[configure an agent](preludes.md#configuring-the-agent) and choose a mode.

- `traits check --review` uses the agent's read arguments and applies dismissals
  without repeating conformance checks. It prints the agent's summary to stderr,
  which shows why a deviation was kept. Custom commands must enforce read-only
  access themselves.
- `traits check --fix-deviations` allows edits and verifies them using the
  remaining check allowance. The CLI shows counts before editing and lists
  remaining deviations, unfinished checks and uncertain findings in the outcomes
  table after verification. Add `--verbose` to see the initial report and full
  uncertain details.
- `traits check --fix-uncertain` runs a separate read-only agent when there are
  uncertain findings, even if there are no deviations. It receives examples
  grouped by trait. For uncertain applicability it can clarify the subject. For
  uncertain conformance it can clarify the assertion. Each changed trait needs a
  reason. Traits validates each proposal, records the change in `traits.journal`
  when the journal is on and reruns the check with the remaining allowance. A
  clearer trait can reveal a deviation.

Combine both flags to fix source files first, then refine traits using the
verified results. Each pass skips its agent when there is nothing to address.
The two flags replace `--fix-deviations`. Keep `--review` separate for read-only
review. The deviation repair agent works directly in the workspace. Review its
changes even if validation fails. Traits does not roll back edits.

### Repeating fixes

Use `traits check --fix-deviations --loop` to fix deviations introduced by
earlier edits. Bare `--loop` has no pass limit. Use `--loop=N` to cap the total
number of passes including the first, for example
`traits check --fix-deviations --fix-uncertain --loop=3`. Without `--loop`, the
selected fixes run once.

Each pass runs only the selected fixes, in the same order, using the previous
verification results. All passes share one check allowance. The loop stops when
no selected fix applies, the check result is unchanged, checks are incomplete,
the allowance runs out, an error occurs or the pass limit is reached. Remaining
deviations still give exit code 1, as do contradicting traits. Uncertain
findings alone still give 0.

The deviation review agent receives the report grouped by file. Every deviation
receives a `metadata.id`, numbered from 1 across the review. Only deviations
from completed assessments without preludes have `metadata.dismissible: true`.
The agent can still fix other deviations. Review skips the agent when there are
no eligible findings.

The fix summary tracks accepted dismissals by original finding ID. Other
findings match by path, trait, and exact source range. A shifted range can
appear as one fixed finding and one new finding. A finding that disappears
during an incomplete check counts as unverified.

## How Traits reads agent output

Deviation review captures agent stdout for dismissal extraction. For refinement
the agent returns a JSON array on stdout. Each proposal includes `trait` (the
trait file path), `reason` and the revised `subject` or `assertion` or both. An
empty array leaves everything unchanged. The CLI lists accepted dismissals
alongside remaining findings, preserving the original trait and source range.
For example:

```text
  file.ts
    dismissed  2:5–3:1    traits/example.md
    deviation  12:1–14:8  traits/prefer-constants.md

  other.ts
    deviation  4:1–4:8  traits/example.md
```

Each file lists findings in source order, then by trait path for the same range.
Narrow terminals move overflowing columns to indented lines. Redirected output
keeps the file headings and indentation without color. The agent’s explanation
stays out of the terminal.

During a check, interactive stderr shows the completed check count and up to
eight checks grouped by file. A spinner marks a running check. A ✗ marks a
recent deviation, which review may later dismiss. The final report includes all
remaining findings.

Traits shows a spinner and elapsed time on stderr during review and refinement.
The timer measures how long the agent has been running. CI, redirected stderr
and `--verbose` use separate start and finish lines.

While a review, fix or refinement agent runs, Traits prints each line the agent
writes to its stderr, as it arrives. Each line starts with `│` so that it reads
apart from Traits’ own messages:

```text
Agent (opencode) started
│ → Read packages/traits/Review/Findings.ts
│ → Grep "Effect.fn"
Agent finished
```

Traits removes color codes and blank lines and changes nothing else. What
appears depends on the agent: OpenCode writes its tool calls to stderr, and a
custom command shows whatever it logs there. Prelude agents run in the
background during the check and stay silent unless one exits nonzero, when
Traits shows the last 4,096 characters of its diagnostics. Redirecting Traits’
stdout saves the report without any of these messages.

The agent should start each dismissal with its finding ID and a false-positive
verdict, followed by concrete evidence on the same line (at most 2,000
characters). A reference to a related finding in the explanation does not change
the target. Give each verdict its own line. For example,
`#2 is a false positive because this literal is encoded test input.` A finding
stays open when the line chosen for it starts with another finding's ID. The
other dismissals still apply.

A dismissal applies only to the file version the agent reviewed. Editing any
part of a file invalidates proposals for that file, even if the excerpt stays
the same. Traits rechecks the edited file. With `--loop`, the agent can review
remaining deviations against the new version on a subsequent pass.

Traits sends the agent's stdout and the original findings to the decision model.
For each finding, the model selects a line that explicitly dismisses it or
selects none. The model considers retractions and distinguishes references to
related findings from multiple verdicts on one line. Traits requires a
probability above 50%, rejects reused lines, and checks that the first finding
ID, if present, matches the target.

Extraction shares the check allowance and may batch large reports. If the
allowance runs out before extraction or the response is invalid, Traits saves no
new dismissals and reports an incomplete run. A successful edit with empty
stdout skips extraction.

## Recording dismissals through MCP

Call `dismiss` once with the verified false positives marked
`metadata.dismissible: true` in the latest `check` response. Give each finding
its own evidence. This makes no model call.

```json
{
  "dismissals": [
    { "id": 2, "reason": "This literal is encoded test input." },
    {
      "id": 5,
      "reason": "The caller validates the path before passing it here."
    }
  ]
}
```

The response lists accepted IDs and pairs each rejected ID with its reason.
Valid entries still apply when others are rejected.

```json
{ "accepted": [5], "rejected": [{ "id": 2, "reason": "Stale" }] }
```

- `Stale` means the ID is unknown, expired or no longer matches a current
  deviation. Check again and review the latest findings.
- `Duplicate` means the same ID appeared more than once. Submit it once.
- `NotDismissible` means the finding cannot be dismissed. Skip it.
- `Unreadable` means the file could not be read. Resolve file access before
  checking again.

Every deviation receives a unique ID within the MCP session. Each ID expires
when its dismissal is accepted or the next check succeeds. A failed check leaves
the previous IDs available. You can retry a rejected ID after correcting the
problem, as long as the file and trait still match the original finding.

## Saved dismissals

Only the dismissed segment passes. Its original conformance score stays intact.
Traits saves the explanation alongside the score in `traits.sqlite` for
cacheable assessments. Only completed assessments without preludes can receive
dismissals.

A segment is the whole file when the file fits in about 4,000 tokens. A larger
file is cut at the boundaries of its own units, such as top-level statements,
Markdown blocks or configuration sections, and consecutive units are joined up
to that size. A finding reports that something within its segment deviates from
the trait, and a dismissal passes everything in that segment. Dismiss a finding
only after confirming that nothing in its location, or in the whole file when it
has no location, deviates from the trait.

A dismissal applies only while the checked file matches its original path and
contents, the trait keeps its path, subject, assertion, purpose and body, and
the decision model stays the same. Editing a trait's name or filters keeps its
dismissals. Traits stores the configured `provider/model` string with each saved
decision. Changing either part stops every saved decision from applying,
including dismissals. A change behind the same provider alias goes undetected.

Threshold changes reuse saved probabilities without calling the model. Traits
applies a dismissal only while the same segment would still deviate from the
trait. Changing the allowance or concurrency preserves saved scores and
dismissals.

Even an edit elsewhere in the same file invalidates a previously saved
dismissal. Changed files and traits are checked normally using the remaining
allowance.
